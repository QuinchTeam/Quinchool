from __future__ import annotations

from functools import lru_cache
from typing import ClassVar

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config: ClassVar[SettingsConfigDict] = SettingsConfigDict(
        env_file=".env", extra="ignore"
    )

    # Empty until the operator has permission for automated access to a board.
    authorized_job_sources: str = ""
    extraction_model: str = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"

    # Missing provider keys skip that provider and continue the fallback chain.
    cloudflare_account_id: str = ""
    cloudflare_api_token: str = ""
    openrouter_api_key: str = ""
    groq_api_key: str = ""

    # Tracing is disabled unless both Langfuse keys are present.
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = ""

    otel_exporter_otlp_endpoint: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
