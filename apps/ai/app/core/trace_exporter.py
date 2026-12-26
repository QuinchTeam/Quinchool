import re

from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.trace import Event, ReadableSpan
from opentelemetry.trace import Link, Status

from app.core.contract import CONTRACT
from app.core.logging import safe_fields


def sanitize_span(span: ReadableSpan) -> ReadableSpan:
    attributes = span.attributes or {}
    safe = safe_fields(attributes)
    route = attributes.get("http.route")
    if isinstance(route, str) and route in CONTRACT["aiOperations"]:
        safe["http.route"] = route
    feature = attributes.get("app.domain")
    if isinstance(feature, str) and (
        feature in CONTRACT["domains"] or feature in CONTRACT["aliases"]
    ):
        safe["app.domain"] = feature
    for key in ("http.request.method", "http.method"):
        method = attributes.get(key)
        if method in ("GET", "POST"):
            safe[key] = method
    for key in ("http.response.status_code", "http.status_code"):
        status = attributes.get(key)
        if isinstance(status, int) and 100 <= status <= 599:
            safe[key] = status
    for key, label in (
        ("gen_ai.provider.name", "providerId"),
        ("gen_ai.request.model", "providerModelId"),
        ("error.type", "errorName"),
    ):
        allowed = safe_fields({label: attributes.get(key)})
        if label in allowed:
            safe[key] = allowed[label]
    for key in ("gen_ai.usage.input_tokens", "gen_ai.usage.output_tokens"):
        value = attributes.get(key)
        if isinstance(value, int) and value >= 0:
            safe[key] = value
    events = []
    for event in span.events:
        error_type = (event.attributes or {}).get("exception.type")
        events.append(
            Event(
                event.name
                if event.name in {"exception", "provider.unconfigured"}
                else "event",
                {"exception.type": error_type}
                if isinstance(error_type, str)
                and re.fullmatch(
                    r"Error|[A-Za-z][A-Za-z0-9]*(Error|Exception)", error_type
                )
                else {},
                event.timestamp,
            )
        )
    return ReadableSpan(
        name=span.name
        if re.fullmatch(r"[a-zA-Z][a-zA-Z0-9.-]{0,79}", span.name)
        else "application.request",
        context=span.context,
        parent=span.parent,
        resource=span.resource,
        attributes=safe,
        events=events,
        links=[Link(link.context) for link in span.links],
        kind=span.kind,
        status=Status(span.status.status_code),
        start_time=span.start_time,
        end_time=span.end_time,
        instrumentation_scope=span.instrumentation_scope,
    )


class SafeTraceExporter(OTLPSpanExporter):
    def export(self, spans):
        return super().export([sanitize_span(span) for span in spans])
