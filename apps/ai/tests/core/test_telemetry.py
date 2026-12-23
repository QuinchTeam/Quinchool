from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from opentelemetry.sdk._logs.export import InMemoryLogRecordExporter
from opentelemetry.sdk.metrics.export import InMemoryMetricReader
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from app.core.config import Settings
from app.core.request_telemetry import RequestTelemetry
from app.core.telemetry import instrument_app, shutdown_telemetry


def test_tracing_disabled_without_endpoint():
    with patch(
        "app.core.telemetry.get_settings",
        return_value=Settings(_env_file=None, otel_exporter_otlp_endpoint=""),
    ):
        assert instrument_app() is None


def test_incoming_trace_context_is_preserved():
    app = FastAPI()
    metrics = InMemoryMetricReader()
    logs = InMemoryLogRecordExporter()
    exporter = InMemorySpanExporter()
    with (
        patch(
            "app.core.telemetry.get_settings",
            return_value=Settings(
                _env_file=None, otel_exporter_otlp_endpoint="http://localhost:4318"
            ),
        ),
        patch("app.core.telemetry.SafeTraceExporter", return_value=exporter),
        patch("app.core.telemetry.OTLPLogExporter", return_value=logs),
        patch("app.core.telemetry.PeriodicExportingMetricReader", return_value=metrics),
    ):
        provider = instrument_app()

    app.add_middleware(RequestTelemetry)

    @app.get("/chatbot")
    def health():
        return {"status": "ok"}

    try:
        with TestClient(app) as client:
            response = client.get(
                "/chatbot",
                headers={
                    "traceparent": "00-11111111111111111111111111111111-2222222222222222-01"
                },
            )
        assert response.status_code == 200
        assert provider is not None
        provider.force_flush()
        spans = exporter.get_finished_spans()
        assert len(spans) == 1
        instruments = (
            metrics.get_metrics_data().resource_metrics[0].scope_metrics[0].metrics
        )
        assert {metric.name for metric in instruments} == {
            "quinchool.requests",
            "quinchool.request.duration",
        }
        assert spans[0].context.trace_id == int("1" * 32, 16)
        assert spans[0].parent.span_id == int("2" * 16, 16)
        assert spans[0].resource.attributes["service.name"] == "quinchool-ai"
    finally:
        shutdown_telemetry()
