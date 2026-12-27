import time

from opentelemetry.sdk.logs import LoggerProvider
from opentelemetry.sdk.logs.export import (
    InMemoryLogRecordExporter,
    SimpleLogRecordProcessor,
)
from opentelemetry.sdk.trace import TracerProvider

from app.core.logging import configure_logs, log_event, safe_fields


def test_otlp_logs_preserve_severity_and_trace_without_private_fields():
    exporter = InMemoryLogRecordExporter()
    provider = LoggerProvider()
    provider.add_log_record_processor(SimpleLogRecordProcessor(exporter))
    configure_logs(provider)
    tracer = TracerProvider()
    try:
        with (
            tracer.get_tracer("test").start_as_current_span("chatbot.respond") as span,
        ):
            started = time.time_ns()
            log_event(
                "warn",
                "chatbot",
                "provider.failed",
                {
                    "errorMessage": "private prompt",
                    "errorName": "RuntimeError",
                    "attempt": 1,
                },
            )
        record = exporter.get_finished_logs()[0].log_record
        assert record.timestamp is not None
        assert started <= record.timestamp <= time.time_ns()
        assert record.trace_id == span.get_span_context().trace_id
        assert record.span_id == span.get_span_context().span_id
        assert record.severity_text == "WARN"
        assert record.attributes["app.domain"] == "chatbot"
        assert "private prompt" not in str(record.attributes)
    finally:
        configure_logs(None)
        provider.shutdown()
        tracer.shutdown()


def test_scan_fields_reject_arbitrary_labels_and_numeric_secrets():
    safe = {
        "scanId": "12345678-1111-4222-8333-123456789abc",
        "mode": "llm-based",
        "source": "JobStreet",
        "duplicateCount": 3,
        "missingDateCount": 1,
        "documentIndex": 2,
        "dateKind": "updated",
        "dateFormat": "relative",
        "dateOutcome": "no-snapshot",
        "oldestAgeMinutes": 120,
        "unanchoredAgeCount": 1,
        "labelDateCount": 2,
        "daysOutsideWindow": 7,
        "missingCompanyCount": 1,
        "emptySkillsCount": 2,
        "invalidLinkCount": 1,
        "providerModelId": "@cf/meta/llama-3.3-70b",
    }
    assert (
        safe_fields(
            {
                **safe,
                "token": 123,
                "prompt": "private",
                "pageUrl": "https://private",
                "capturedAt": "2026-12-26T00:00:00Z",
                "postedText": "private",
                "discovery": "personal",
                "providerId": "https://private",
                "attempt": -1,
                "durationMs": float("nan"),
            }
        )
        == safe
    )
    assert not safe_fields(
        {
            "scanId": "a" * 36,
            "providerModelId": "https://secret",
            "operation": "private/prompt",
            "dateKind": "Updated by user",
            "dateFormat": "private",
            "dateOutcome": "https://private",
        }
    )
