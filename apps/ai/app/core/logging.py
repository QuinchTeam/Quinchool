import math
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


_COUNTS = {"status", "durationMs", *CONTRACT["domainCounts"]}
_OPTIONS = CONTRACT["domainOptions"]
_LABELS = {
    "operation": r"[a-z][a-z0-9._-]{0,79}",
    "providerId": r"[a-zA-Z0-9._-]{1,64}",
    "providerModelId": r"@?[a-zA-Z0-9][a-zA-Z0-9./_:-]{0,126}",
    "errorName": r"[a-zA-Z][a-zA-Z0-9_]{0,63}",
    "sentry.event_id": r"[0-9a-f]{32}",
}


def valid_scan_id(value: object) -> bool:
    return isinstance(value, str) and bool(
        re.fullmatch(
            r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}",
            value,
            re.IGNORECASE,
        )
    )


def safe_fields(fields: Mapping[str, object]) -> dict[str, str | int | float | bool]:
    result: dict[str, str | int | float | bool] = {}
    for key, value in fields.items():
        if key in _COUNTS:
            if (
                isinstance(value, int)
                and 0 <= value < 2**63
                or isinstance(value, float)
                and math.isfinite(value)
                and value >= 0
            ):
                result[key] = value
            continue
        if not isinstance(value, str):
            continue
        if (
            (key == "scanId" and valid_scan_id(value))
            or (key in _OPTIONS and value in _OPTIONS[key])
            or (
                key in _LABELS
                and "://" not in value
                and re.fullmatch(_LABELS[key], value)
            )
        ):
            result[key] = value
    return result


def log_event(
    level: Literal["info", "warn", "error"],
    service: str,
    event: str,
    fields: Mapping[str, object] | None = None,
) -> None:
    if _logger is None:
        return
    attributes = {"app.domain": domain_name(service), **safe_fields(fields or {})}
    _logger.emit(
        timestamp=time.time_ns(),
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
