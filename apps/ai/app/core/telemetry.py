from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from functools import wraps
from typing import ParamSpec, TypeVar

import sentry_sdk
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.log_exporter import OTLPLogExporter
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.sdk.logs import LoggerProvider
from opentelemetry.sdk.logs.export import BatchLogRecordProcessor
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from app.core.config import get_settings
from app.core.contract import CONTRACT, domain_name
from app.core.logging import configure_logs, safe_fields
from app.core.trace_exporter import SafeTraceExporter

P = ParamSpec("P")
T = TypeVar("T")

_provider: TracerProvider | None = None
_log_provider: LoggerProvider | None = None
_meter_provider: MeterProvider | None = None
_count = None
_duration = None


def domain_tracer():
    return (_provider or trace.get_tracer_provider()).get_tracer(CONTRACT["scope"])


def span_failure(span: trace.Span, error: Exception) -> None:
    span.set_status(trace.Status(trace.StatusCode.ERROR))
    span.set_attribute("error.type", type(error).__name__)
    span.add_event("exception", {"exception.type": type(error).__name__})


def annotate(**fields: object) -> None:
    trace.get_current_span().set_attributes(safe_fields(fields))


def record_usage(input_tokens: int | None, output_tokens: int | None) -> None:
    span = trace.get_current_span()
    if input_tokens is not None and input_tokens >= 0:
        span.set_attribute("gen_ai.usage.input_tokens", input_tokens)
    if output_tokens is not None and output_tokens >= 0:
        span.set_attribute("gen_ai.usage.output_tokens", output_tokens)


@contextmanager
def domain_span(
    name: str, *, provider: str | None = None, model: str | None = None
) -> Iterator[trace.Span]:
    attributes = {"app.domain": domain_name(name.split(".")[0])}
    if provider and model:
        labels = safe_fields({"providerId": provider, "providerModelId": model})
        if "providerId" in labels and "providerModelId" in labels:
            attributes.update(
                {"gen_ai.provider.name": provider, "gen_ai.request.model": model}
            )
    with domain_tracer().start_as_current_span(
        name,
        attributes=attributes,
        kind=trace.SpanKind.CLIENT if provider else trace.SpanKind.INTERNAL,
        record_exception=False,
        set_status_on_exception=False,
    ) as span:
        try:
            yield span
        except Exception as error:
            span_failure(span, error)
            raise


def domain_operation(name: str):
    def decorate(run: Callable[P, Awaitable[T]]) -> Callable[P, Awaitable[T]]:
        @wraps(run)
        async def wrapped(*args: P.args, **kwargs: P.kwargs) -> T:
            with domain_span(name):
                return await run(*args, **kwargs)

        return wrapped

    return decorate


def measure(domain: str, outcome: str, duration: float):
    if _count and _duration:
        _count.add(1, {"app.domain": domain, "outcome": outcome})
        _duration.record(duration, {"app.domain": domain})


def shutdown_telemetry():
    global _provider, _log_provider, _meter_provider, _count, _duration
    for provider in (_provider, _log_provider, _meter_provider):
        if provider is not None:
            provider.shutdown()
    _provider = _log_provider = _meter_provider = _count = _duration = None
    configure_logs(None)
    sentry_sdk.flush(timeout=2)


def instrument_app():
    global _provider, _log_provider, _meter_provider, _count, _duration
    settings = get_settings()
    if settings.sentry_dsn:
        sentry_sdk.init(
            dsn=settings.sentry_dsn,
            environment="production",
            default_integrations=False,
            auto_enabling_integrations=False,
            data_collection={
                "user_info": False,
                "cookies": {"mode": "off"},
                "http_headers": {"request": {"mode": "off"}},
                "http_bodies": [],
                "url_query_params": {"mode": "off"},
                "stack_frame_variables": False,
            },
            auto_session_tracking=False,
            max_breadcrumbs=0,
        )
    endpoint = settings.otel_exporter_otlp_endpoint.strip().rstrip("/")
    if not endpoint:
        return None
    resource = Resource({"service.name": CONTRACT["services"]["ai"]})
    _provider = TracerProvider(resource=resource)
    _provider.add_span_processor(
        BatchSpanProcessor(
            SafeTraceExporter(endpoint=f"{endpoint}/v1/traces", timeout=3)
        )
    )
    _log_provider = LoggerProvider(resource=resource)
    _log_provider.add_log_record_processor(
        BatchLogRecordProcessor(
            OTLPLogExporter(endpoint=f"{endpoint}/v1/logs", timeout=3)
        )
    )
    configure_logs(_log_provider)
    _meter_provider = MeterProvider(
        resource=resource,
        metric_readers=[
            PeriodicExportingMetricReader(
                OTLPMetricExporter(endpoint=f"{endpoint}/v1/metrics", timeout=3),
                export_interval_millis=15000,
            )
        ],
    )
    meter = _meter_provider.get_meter(CONTRACT["scope"])
    metrics = CONTRACT["metrics"]
    _count = meter.create_counter(metrics["requests"])
    _duration = meter.create_histogram(
        metrics["duration"],
        unit=metrics["unit"],
        explicit_bucket_boundaries_advisory=metrics["buckets"],
    )
    return _provider
