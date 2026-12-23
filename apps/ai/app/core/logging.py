import re
import time
from collections.abc import Mapping
from typing import Literal

from opentelemetry import trace
from opentelemetry.logs import SeverityNumber

from app.core.contract import CONTRACT, domain_name

_logger = None


def configure_logs(provider):
    global _logger
    _logger = provider.get_logger(CONTRACT["scope"]) if provider is not None else None


def log_event(
    level: Literal["info", "warn", "error"],
    service: str,
    event: str,
    fields: Mapping[str, object] | None = None,
) -> None:
    if _logger is None:
        return
    attributes = {"app.domain": domain_name(service)}
    for key, value in (fields or {}).items():
        if (
            isinstance(value, (int, float, bool))
            or isinstance(value, str)
            and key
            in {
                "operation",
                "discovery",
                "providerId",
                "providerModelId",
                "errorName",
                "sentry.event_id",
            }
            and re.fullmatch(r"[a-zA-Z0-9./_:@-]{1,128}", value)
            or key == "scanId"
            and isinstance(value, str)
            and re.fullmatch(r"[a-fA-F0-9-]{36}", value)
        ):
            attributes[key] = value
    _logger.emit(
        body=event,
        context=trace.set_span_in_context(trace.get_current_span()),
        severity_number={
            "info": SeverityNumber.INFO,
            "warn": SeverityNumber.WARN,
            "error": SeverityNumber.ERROR,
        }[level],
        severity_text=level.upper(),
        attributes=attributes,
    )


def log_jobs_scraper(level, event: str, scan_id: str, fields=None) -> None:
    log_event(level, "jobs-scraper", event, {"scanId": scan_id, **(fields or {})})


def elapsed_ms(started_at: float) -> int:
    return round((time.monotonic() - started_at) * 1000)
