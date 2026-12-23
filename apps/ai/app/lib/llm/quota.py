"""Short-lived quota hints for one AI process. Providers enforce account limits."""

from __future__ import annotations

import asyncio
import math
import re
import time

import httpx

from app.core.logging import log_event
from app.lib.llm.errors import ProviderHttpError
from app.modules.text_generation.schemas import TextGenerationProviderId

# Input and output neurons per million tokens, including the JSON scraper.
# https://developers.cloudflare.com/workers-ai/platform/pricing/
_NEURONS_PER_MILLION = {
    "@cf/openai/gpt-oss-120b": (31818, 68182),
    "@cf/openai/gpt-oss-20b": (18182, 27273),
    "@cf/google/gemma-4-26b-a4b-it": (9091, 27273),
    "@cf/qwen/qwen3.8-27b": (40909, 290909),
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast": (26668, 204805),
}
_DAY = 86400
_DAILY_NEURONS = 10_000


def _seconds(value: str) -> float:
    # Retry-After is in seconds. Groq also returns durations like 2m59.56s.
    if re.fullmatch(r"\d+(?:\.\d+)?", value):
        return float(value)
    units = {"h": 3600, "m": 60, "s": 1, "ms": 0.001}
    return sum(
        float(amount) * units[unit]
        for amount, unit in re.findall(r"(\d+(?:\.\d+)?)(ms|h|m|s)", value)
    )


class QuotaTracker:
    def __init__(self) -> None:
        self._blocked_until: dict[str, float] = {}
        self._openrouter_lock = asyncio.Lock()
        self._refresh_at = 0.0
        self._remaining: int | None = None
        self._day = 0
        self._neurons = 0.0

    async def reserve(
        self, client: httpx.AsyncClient, provider: TextGenerationProviderId, model: str
    ) -> None:
        now = time.time()
        if any(self._blocked_until.get(key, 0) > now for key in (provider, model)):
            raise ProviderHttpError("Provider quota temporarily unavailable.", 429)
        if provider != "openrouter":
            return

        # All :free models share one daily counter, including failed attempts.
        async with self._openrouter_lock:
            now = time.time()
            if now >= self._refresh_at:
                self._refresh_at = min(now + 60, (now // _DAY + 1) * _DAY)
                self._remaining = None
                try:
                    response = await client.get("key", timeout=3)
                    response.raise_for_status()
                    daily = response.json()["data"]["free_model_daily_requests"]
                    if type(daily["remaining"]) is int:
                        self._remaining = daily["remaining"]
                except (httpx.HTTPError, ValueError, KeyError, TypeError):
                    # Older or restricted keys may expose only inference errors.
                    log_event(
                        "warn",
                        "text-generation",
                        "quota.unknown",
                        {"providerId": provider},
                    )
            if self._remaining is not None:
                if self._remaining <= 0:
                    raise ProviderHttpError(
                        "OpenRouter free daily quota exhausted.", 429
                    )
                self._remaining -= 1
                log_event(
                    "info",
                    "text-generation",
                    "quota.remaining",
                    {"providerId": provider, "requestsRemaining": self._remaining},
                )

    def observe(
        self,
        provider: TextGenerationProviderId,
        model: str,
        status: int,
        headers: httpx.Headers,
        *,
        error_code: int | None = None,
        usage: dict[str, object] | None = None,
    ) -> None:
        now = time.time()
        tomorrow = (now // _DAY + 1) * _DAY
        fields = {"providerId": provider, "providerModelId": model}
        if status == 429:
            retry_after = _seconds(headers.get("retry-after", ""))
            delay = retry_after or 60
            scope = model
            if provider == "cloudflare-workers-ai" and error_code == 3036:
                # Daily allocation is shared. Capacity errors only affect one route.
                scope, delay = provider, tomorrow - now
            reset = headers.get("x-ratelimit-reset", "")
            if provider == "openrouter" and reset.isdigit():
                # OpenRouter's platform-wide reset is a Unix timestamp in ms.
                scope = provider
                delay = max(float(reset) / 1000 - now, retry_after, 1)
            self._blocked_until[scope] = max(
                self._blocked_until.get(scope, 0), now + delay
            )
            log_event(
                "warn",
                "text-generation",
                "quota.limited",
                {**fields, "retryAfterSeconds": math.ceil(delay)},
            )
            return

        metrics: dict[str, int] = {}
        if provider == "groq":
            for unit in ("requests", "tokens"):
                remaining = headers.get(f"x-ratelimit-remaining-{unit}", "")
                if remaining.isdigit():
                    metrics[f"{unit}Remaining"] = int(remaining)
                    if int(remaining) == 0:
                        delay = _seconds(headers.get(f"x-ratelimit-reset-{unit}", ""))
                        self._blocked_until[model] = max(
                            self._blocked_until.get(model, 0), now + (delay or 60)
                        )
        elif (
            provider == "cloudflare-workers-ai"
            and usage
            and model in _NEURONS_PER_MILLION
        ):
            if self._day != int(now // _DAY):
                self._day = int(now // _DAY)
                self._neurons = 0.0
            prompt = usage.get("prompt_tokens", usage.get("input_tokens"))
            completion = usage.get("completion_tokens", usage.get("output_tokens"))
            if isinstance(prompt, int) and isinstance(completion, int):
                rate_in, rate_out = _NEURONS_PER_MILLION[model]
                self._neurons += (prompt * rate_in + completion * rate_out) / 1_000_000
                metrics["estimatedNeuronsRemaining"] = max(
                    0, int(_DAILY_NEURONS - self._neurons)
                )
                if self._neurons >= _DAILY_NEURONS:
                    self._blocked_until[provider] = tomorrow
        if metrics:
            log_event(
                "info", "text-generation", "quota.remaining", {**fields, **metrics}
            )


quota = QuotaTracker()
