"""Check provider catalogs on demand without sending a prompt or probing /health."""

from __future__ import annotations

import asyncio
import time

import httpx

from app.core.config import get_settings
from app.core.logging import log_event
from app.lib.llm.errors import ProviderHttpError
from app.lib.llm.models import TEXT_GENERATION_MODELS
from app.modules.text_generation.schemas import TextGenerationProviderId

_catalogs: dict[TextGenerationProviderId, tuple[float, set[str]]] = {}


async def _catalog(
    client: httpx.AsyncClient, provider: TextGenerationProviderId
) -> set[str]:
    cloudflare = provider == "cloudflare-workers-ai"
    models: set[str] = set()
    for page in range(1, 11):
        response = await client.get(
            f"models/search?per_page=100&page={page}" if cloudflare else "models"
        )
        response.raise_for_status()
        rows = response.json()["result" if cloudflare else "data"]
        if not isinstance(rows, list):
            raise TypeError("Unexpected model catalog")
        for row in rows:
            if not isinstance(row, dict):
                raise TypeError("Unexpected catalog entry")
            name = row.get("name" if cloudflare else "id")
            if not isinstance(name, str) or not name:
                raise ValueError("Missing catalog model ID")
            if row.get("active") is not False:
                models.add(name)
        if not cloudflare or len(rows) < 100:
            break
    else:
        raise ValueError("Incomplete model catalog")

    if not models:
        raise ValueError("Empty model catalog")
    return models


async def check_availability(
    client: httpx.AsyncClient, provider: TextGenerationProviderId, model: str
) -> None:
    now = time.monotonic()
    expires, models = _catalogs.get(provider, (0, set()))
    if now >= expires:
        try:
            async with asyncio.timeout(3):
                models = await _catalog(client, provider)
        except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError):
            # Metadata outages must not disable working inference endpoints.
            _catalogs[provider] = (now + 300, set())
            log_event(
                "warn",
                "text-generation",
                "catalog.unavailable",
                {"providerId": provider},
            )
            return

        _catalogs[provider] = (now + 3600, models)
        expected = {
            routes[provider]
            for routes in TEXT_GENERATION_MODELS.values()
            if provider in routes
        }
        if provider == "cloudflare-workers-ai":
            expected.add(get_settings().extraction_model)
        for missing in expected - models:
            log_event(
                "warn",
                "text-generation",
                "model.unlisted",
                {"providerId": provider, "providerModelId": missing},
            )

    if models and model not in models:
        raise ProviderHttpError("Model is absent from the provider catalog.", 404)
