# Provider insertion order is the fallback order.

from __future__ import annotations

from collections.abc import Iterator

from app.modules.text_generation.schemas import (
    TextGenerationModelId,
    TextGenerationProviderId,
)

OPENROUTER_GLM_5_3 = "z-ai/glm-5.3:free"

TEXT_GENERATION_MODELS: dict[
    TextGenerationModelId, dict[TextGenerationProviderId, str]
] = {
    "gpt-oss-120b": {
        "groq": "openai/gpt-oss-120b",
        "cloudflare-workers-ai": "@cf/openai/gpt-oss-120b",
    },
    "gemma-4-31b": {"openrouter": "google/gemma-4-31b-it:free"},
    "gemma-4-26b-a4b": {
        "openrouter": "google/gemma-4-26b-a4b-it:free",
        "cloudflare-workers-ai": "@cf/google/gemma-4-26b-a4b-it",
    },
    "qwen-3.8-27b": {
        "groq": "qwen/qwen3.8-27b",
        "cloudflare-workers-ai": "@cf/qwen/qwen3.8-27b",
    },
    "glm-5.3": {"openrouter": OPENROUTER_GLM_5_3},
    "gpt-oss-20b": {
        "groq": "openai/gpt-oss-20b",
        "cloudflare-workers-ai": "@cf/openai/gpt-oss-20b",
    },
}

# Only follow one backup. A reciprocal pair never recurses.
BACKUP_MODELS: dict[TextGenerationModelId, TextGenerationModelId] = {
    "gpt-oss-120b": "gpt-oss-20b",
    "gpt-oss-20b": "gpt-oss-120b",
    "gemma-4-31b": "gemma-4-26b-a4b",
    "gemma-4-26b-a4b": "gemma-4-31b",
    "qwen-3.8-27b": "gpt-oss-20b",
    "glm-5.3": "gpt-oss-120b",
}


def get_provider_chain(
    model_id: TextGenerationModelId,
) -> list[tuple[TextGenerationProviderId, str]]:
    provider_models = TEXT_GENERATION_MODELS.get(model_id)

    if not provider_models:
        raise ValueError(f"No text-generation providers configured for: {model_id}")

    return list(provider_models.items())


def generation_routes(
    requested: TextGenerationModelId,
) -> Iterator[tuple[TextGenerationModelId, TextGenerationProviderId, str]]:
    for model in (requested, BACKUP_MODELS[requested]):
        for provider, provider_model in get_provider_chain(model):
            yield model, provider, provider_model
