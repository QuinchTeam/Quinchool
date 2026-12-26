from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from app.core.request_telemetry import RequestTelemetry, record_scan


@pytest.mark.parametrize(
    "domain",
    ["chatbot", "jobs-scraper", "resume", "text-generation", "prompt-enhancer"],
)
@pytest.mark.parametrize("status", [200, 422, 503])
def test_every_domain_has_spans_and_outcome_logs(domain, status):
    app = FastAPI()
    app.add_middleware(RequestTelemetry)
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))

    @app.post(f"/{domain}/run")
    async def run():
        return JSONResponse({"private": "payload"}, status_code=status)

    try:
        with (
            patch(
                "app.core.request_telemetry.domain_tracer",
                return_value=provider.get_tracer("test"),
            ),
            patch("app.core.request_telemetry.log_event") as log,
            TestClient(app) as client,
        ):
            assert client.post(f"/{domain}/run").status_code == status
        span = exporter.get_finished_spans()[0]
        expected_domain = "resume-builder" if domain == "resume" else domain
        assert span.attributes["app.domain"] == expected_domain
        assert span.attributes["http.response.status_code"] == status
        assert log.call_count == 1
        assert log.call_args.args[1] == expected_domain
        assert log.call_args.args[0] == (
            "error" if status >= 500 else "warn" if status >= 400 else "info"
        )
        assert "payload" not in str(log.call_args_list)
    finally:
        provider.shutdown()


@pytest.mark.parametrize("stream", [False, True])
def test_failure_despite_http_success_is_reported_once(stream):
    from fastapi.responses import StreamingResponse

    from app.core.request_telemetry import record_failure

    app = FastAPI()
    app.add_middleware(RequestTelemetry)

    @app.post("/jobs-scraper/scan")
    def scan():
        record_scan("12345678-1111-4222-8333-123456789abc")
        if stream:

            async def body():
                yield b"started"
                record_failure(RuntimeError("private resume"), 503)
                yield b"failed"

            return StreamingResponse(body())
        record_failure(RuntimeError("private resume"), 503)
        return {"status": "in-band failure"}

    with (
        patch(
            "app.core.request_telemetry.sentry_sdk.capture_event", return_value="1" * 32
        ) as capture,
        patch("app.core.request_telemetry.log_event") as log,
        patch("app.core.request_telemetry.measure") as measure,
        TestClient(app) as client,
    ):
        assert client.post("/jobs-scraper/scan").status_code == 200
    capture.assert_called_once()
    assert "private resume" not in str(capture.call_args)
    assert log.call_count == 1
    assert log.call_args.args[3]["sentry.event_id"] == "1" * 32
    assert log.call_args.args[3]["operation"] == "jobs-scraper.scan.request"
    assert log.call_args.args[3]["scanId"] == "12345678-1111-4222-8333-123456789abc"
    assert log.call_args.args[3]["errorName"] == "RuntimeError"
    assert measure.call_args.args[:2] == ("jobs-scraper", "failure")
