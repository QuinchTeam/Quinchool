from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from typing import Literal, NamedTuple, cast

import httpx

from app.core.config import get_settings
from app.core.telemetry import domain_span, record_usage
from app.lib.llm.availability import check_availability
from app.lib.llm.errors import ProviderHttpError, ProviderNotConfigured
from app.lib.llm.models import OPENROUTER_GLM_5_3
from app.lib.llm.quota import quota
from app.modules.text_generation.schemas import (
    TextGenerationProviderId,
    TextGenerationUsage,
)

# Leave time for fallback when a provider hangs.
GENERATION_TIMEOUT_SECONDS = 120.0

CLOUDFLARE_API_URL = "https://api.cloudflare.com/client/v4/accounts"
GROQ_API_URL = "https://api.groq.com/openai/v1"
OPENROUTER_API_URL = "https://openrouter.ai/api/v1"


class ProviderText(NamedTuple):
    text: str
    usage: TextGenerationUsage | None


async def generate_cloudflare_workers_ai(
    prompt: str, provider_model_id: str
) -> ProviderText:
    payload: dict[str, object] = {"messages": [{"role": "user", "content": prompt}]}
    if provider_model_id.startswith("@cf/openai/gpt-oss-"):
        # Leave room for reasoning and the final answer on the Workers AI route.
        payload["max_tokens"] = 4096
    result = await _run_cloudflare(provider_model_id, payload)
    # Workers AI serves both chat choices and legacy text response shapes.
    text = _read_choice_text(result) or _read_str(result, "response").strip()

    if not text:
        raise RuntimeError("Cloudflare Workers AI returned no text output")

    return ProviderText(text=text, usage=_read_usage(_read_dict(result, "usage")))


async def _run_cloudflare(model: str, payload: dict[str, object]) -> dict[str, object]:
    settings = get_settings()
    account = _require_key(settings.cloudflare_account_id, "CLOUDFLARE_ACCOUNT_ID")
    body = await _post_json(
        provider="cloudflare-workers-ai",
        model=model,
        base_url=f"{CLOUDFLARE_API_URL}/{account}/ai",
        api_key=_require_key(settings.cloudflare_api_token, "CLOUDFLARE_API_TOKEN"),
        payload=payload,
    )
    return _read_dict(body, "result")


async def extract_cloudflare_json(prompt: str, schema: dict[str, object]) -> object:
    model = get_settings().extraction_model
    with domain_span(
        "jobs-scraper.provider", provider="cloudflare-workers-ai", model=model
    ):
        result = await _run_cloudflare(
            model,
            {
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0,
                "max_tokens": 768,
                "response_format": {"type": "json_schema", "json_schema": schema},
            },
        )
        usage = _read_usage(_read_dict(result, "usage"))
        if usage:
            record_usage(usage.input_tokens, usage.output_tokens)
        answer = result.get("response") or _read_choice_text(result)
        return json.loads(answer) if isinstance(answer, str) else answer


async def generate_groq(prompt: str, provider_model_id: str) -> ProviderText:
    return await _generate_openai_chat(
        api_key=_require_key(get_settings().groq_api_key, "GROQ_API_KEY"),
        provider="groq",
        prompt=prompt,
        provider_model_id=provider_model_id,
    )


async def generate_openrouter(prompt: str, provider_model_id: str) -> ProviderText:
    return await _generate_openai_chat(
        api_key=_require_key(get_settings().openrouter_api_key, "OPENROUTER_API_KEY"),
        provider="openrouter",
        prompt=prompt,
        provider_model_id=provider_model_id,
    )


TEXT_GENERATION_PROVIDERS: dict[
    TextGenerationProviderId, Callable[[str, str], Awaitable[ProviderText]]
] = {
    "cloudflare-workers-ai": generate_cloudflare_workers_ai,
    "openrouter": generate_openrouter,
    "groq": generate_groq,
}


async def _generate_openai_chat(
    *,
    api_key: str,
    provider: Literal["groq", "openrouter"],
    prompt: str,
    provider_model_id: str,
) -> ProviderText:
    payload: dict[str, object] = {
        "model": provider_model_id,
        "messages": [{"role": "user", "content": prompt}],
    }
    if provider_model_id == OPENROUTER_GLM_5_3:
        # GLM defaults to maximum reasoning. Favor lower latency for chat.
        payload["reasoning"] = {"effort": "low"}

    body = await _post_json(
        provider=provider,
        model=provider_model_id,
        base_url=GROQ_API_URL if provider == "groq" else OPENROUTER_API_URL,
        api_key=api_key,
        payload=payload,
    )
    text = _read_choice_text(body)

    if not text:
        raise RuntimeError(f"{provider} returned no text output")

    return ProviderText(text=text, usage=_read_usage(_read_dict(body, "usage")))


async def _post_json(
    *,
    provider: TextGenerationProviderId,
    model: str,
    base_url: str,
    api_key: str,
    payload: dict[str, object],
) -> dict[str, object]:
    cloudflare = provider == "cloudflare-workers-ai"
    async with httpx.AsyncClient(
        base_url=base_url,
        headers={"Authorization": f"Bearer {api_key}"},
        timeout=GENERATION_TIMEOUT_SECONDS,
    ) as client:
        await check_availability(client, provider, model)
        await quota.reserve(client, provider, model)
        path = f"run/{model}" if cloudflare else "chat/completions"
        response = await client.post(path, json=payload)

    try:
        parsed = cast(object, response.json())
    except ValueError:
        parsed = None

    body = cast(dict[str, object], parsed) if isinstance(parsed, dict) else {}
    error = _provider_error(body)
    code = _read_int(error, "code")
    status = response.status_code
    if not response.is_error and (error or body.get("success") is False):
        # A provider can return an error envelope after accepting the request.
        status = code if code and 400 <= code < 600 else 502
    result = _read_dict(body, "result") if cloudflare else body
    quota.observe(
        provider,
        model,
        status,
        response.headers,
        error_code=code,
        usage=_read_dict(result, "usage"),
    )
    if status >= 400:
        raise ProviderHttpError(
            _read_str(error, "message") or f"{provider} request failed ({status})",
            status,
        )

    return body


def _require_key(value: str, name: str) -> str:
    key = value.strip()

    if not key:
        raise ProviderNotConfigured(f"{name} is not configured")

    return key


def _provider_error(body: dict[str, object]) -> dict[str, object]:
    # Cloudflare uses errors[0]; OpenAI-compatible providers use error.message.
    errors = body.get("errors")
    first = errors[0] if isinstance(errors, list) and errors else None
    if isinstance(first, dict):
        return cast(dict[str, object], first)
    return _read_dict(body, "error")


def _read_choice_text(body: dict[str, object]) -> str:
    choices = body.get("choices")
    first = choices[0] if isinstance(choices, list) and choices else None

    if not isinstance(first, dict):
        return ""

    message = _read_dict(cast(dict[str, object], first), "message")

    return _read_str(message, "content").strip()


def _read_usage(usage: dict[str, object]) -> TextGenerationUsage | None:
    if not usage:
        return None

    return TextGenerationUsage(
        input_tokens=_read_int(usage, "prompt_tokens"),
        output_tokens=_read_int(usage, "completion_tokens"),
        total_tokens=_read_int(usage, "total_tokens"),
    )


def _read_dict(body: dict[str, object], key: str) -> dict[str, object]:
    value = body.get(key)

    return cast(dict[str, object], value) if isinstance(value, dict) else {}


def _read_str(body: dict[str, object], key: str) -> str:
    value = body.get(key)

    return value if isinstance(value, str) else ""


def _read_int(body: dict[str, object], key: str) -> int | None:
    value = body.get(key)

    return value if isinstance(value, int) else None
