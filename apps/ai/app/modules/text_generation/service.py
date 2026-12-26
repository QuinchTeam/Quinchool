from __future__ import annotations

import asyncio

from app.core.logging import log_event
from app.core.telemetry import (
    annotate,
    domain_operation,
    domain_span,
    record_usage,
    span_failure,
)
from app.lib.llm.errors import (
    ProviderNotConfigured,
    TextGenerationError,
    map_provider_error,
)
from app.lib.llm.models import generation_routes
from app.lib.llm.providers import TEXT_GENERATION_PROVIDERS
from app.modules.text_generation.schemas import (
    GenerateTextResult,
    PromptEnhancerResult,
    TextGenerationModelId,
)

SERVICE = "text-generation"
# Leave room in Nest's 300s deadline for cold starts and transport.
GENERATION_BUDGET_SECONDS = 240


@domain_operation("text-generation.generate")
async def generate_text(
    model_id: TextGenerationModelId, prompt: str
) -> GenerateTextResult:
    last_error: Exception | None = None
    rate_limit: TextGenerationError | None = None
    routes = list(generation_routes(model_id))

    for attempt, (candidate, provider_id, provider_model_id) in enumerate(
        routes, start=1
    ):
        with domain_span(
            "text-generation.provider", provider=provider_id, model=provider_model_id
        ) as span:
            annotate(attempt=attempt)
            try:
                async with asyncio.timeout(GENERATION_BUDGET_SECONDS / len(routes)):
                    response = await TEXT_GENERATION_PROVIDERS[provider_id](
                        prompt, provider_model_id
                    )
            except ProviderNotConfigured:
                span.add_event("provider.unconfigured")
                continue
            except Exception as error:  # noqa: BLE001 - the next provider gets its turn
                last_error = map_provider_error(error, provider_id, provider_model_id)
                if rate_limit is None and isinstance(last_error, TextGenerationError):
                    rate_limit = last_error
                span_failure(span, error)
                log_event(
                    "warn",
                    SERVICE,
                    "provider.failed",
                    {
                        "errorName": type(error).__name__,
                        "providerId": provider_id,
                        "providerModelId": provider_model_id,
                    },
                )
                continue

            if attempt > 1:
                log_event(
                    "info",
                    SERVICE,
                    "provider.fallback",
                    {
                        "attempt": attempt,
                        "providerId": provider_id,
                        "providerModelId": provider_model_id,
                    },
                )
            usage = response.usage
            if usage:
                record_usage(usage.input_tokens, usage.output_tokens)

            return GenerateTextResult(
                model_id=candidate,
                provider_id=provider_id,
                provider_model_id=provider_model_id,
                text=response.text,
                usage=usage,
            )

    raise (
        rate_limit
        or last_error
        or RuntimeError(f"Text generation failed for model: {model_id}")
    )


@domain_operation("prompt-enhancer.enhance")
async def enhance_prompt(
    model_id: TextGenerationModelId, raw_prompt: str
) -> PromptEnhancerResult:
    result = await generate_text(model_id, build_enhanced_prompt(raw_prompt))

    return PromptEnhancerResult(enhanced_prompt=result.text)


def build_enhanced_prompt(raw_prompt: str) -> str:
    return f"""You are an expert prompt engineer. Turn the user's rough request into a polished, self-contained prompt that produces a strong result.

Preserve the user's intent. Add useful structure, clear constraints, relevant context, and an explicit output format only when they improve the request. Do not answer the request itself. Return only the enhanced prompt, with no preamble or explanation.

<raw-prompt>
{raw_prompt}
</raw-prompt>"""
