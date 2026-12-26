from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import Status, StatusCode

from app.core.trace_exporter import sanitize_span


def test_infrastructure_export_omits_urls_payloads_and_raw_exceptions():
    provider = TracerProvider()
    exporter = InMemorySpanExporter()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    try:
        with provider.get_tracer("test").start_as_current_span(
            "GET /private?token=secret"
        ) as span:
            span.set_attribute("url.full", "private prompt")
            span.set_attribute("app.domain", "resume")
            span.record_exception(RuntimeError("private resume"))
            span.set_status(Status(StatusCode.ERROR, "private provider response"))
        original = exporter.get_finished_spans()[0]
        safe = sanitize_span(original)
        assert safe.context == original.context
        assert safe.parent == original.parent
        assert safe.start_time == original.start_time
        assert safe.status.status_code == StatusCode.ERROR
        assert safe.status.description is None
        assert safe.attributes == {"app.domain": "resume"}
        assert safe.name == "application.request"
        assert "private" not in safe.to_json()
        assert original.attributes["url.full"] == "private prompt"
    finally:
        provider.shutdown()


def test_scraper_span_keeps_counts_and_usage_without_personal_data():
    provider = TracerProvider()
    exporter = InMemorySpanExporter()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    try:
        with provider.get_tracer("test").start_as_current_span(
            "jobs-scraper.provider"
        ) as span:
            span.set_attributes(
                {
                    "app.domain": "jobs-scraper",
                    "documentCount": 4,
                    "gen_ai.usage.input_tokens": 12,
                    "gen_ai.provider.name": "cloudflare-workers-ai",
                    "gen_ai.request.model": "https://private",
                    "error.type": "ProviderHttpError",
                    "gen_ai.prompt": "private",
                    "email": "private",
                    "scanId": "private",
                }
            )
            span.record_exception(RuntimeError("private"))
        safe = sanitize_span(exporter.get_finished_spans()[0])
        assert safe.attributes["documentCount"] == 4
        assert safe.attributes["gen_ai.usage.input_tokens"] == 12
        assert safe.attributes["error.type"] == "ProviderHttpError"
        assert "private" not in safe.to_json()
    finally:
        provider.shutdown()
