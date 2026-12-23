import asyncio
import time
from contextvars import ContextVar
from dataclasses import dataclass
from pathlib import Path
from traceback import extract_tb

import sentry_sdk
from opentelemetry import trace
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

from app.core.contract import CONTRACT, domain_name
from app.core.logging import log_event
from app.core.telemetry import domain_tracer, measure


@dataclass
class Outcome:
    status: int = 500
    error: Exception | None = None


# A streamed scan may fail after HTTP 200. Its task inherits this request's outcome.
_current: ContextVar[Outcome | None] = ContextVar("outcome", default=None)


def record_failure(error: Exception, status: int):
    state = _current.get()
    if state:
        state.error = error
        state.status = status


def capture_failure(operation, span, error):
    context = span.get_span_context()
    frames = (
        [
            {
                "filename": Path(frame.filename).name,
                "function": frame.name,
                "lineno": frame.lineno,
            }
            for frame in extract_tb(error.__traceback__)
        ]
        if error
        else []
    )
    return sentry_sdk.capture_event(
        {
            "level": "error",
            "tags": {
                "service": CONTRACT["services"]["ai"],
                "operation": operation,
                "app.domain": operation.split(".")[0],
            },
            "contexts": {
                "trace": {
                    "trace_id": f"{context.trace_id:032x}",
                    "span_id": f"{context.span_id:016x}",
                }
            }
            if context.is_valid
            else {},
            "exception": {
                "values": [
                    {
                        "type": type(error).__name__ if error else "HttpServerError",
                        "value": f"{operation} failed",
                        "stacktrace": {"frames": frames},
                    }
                ]
            },
        }
    )


class RequestTelemetry:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] == "/health":
            return await self.app(scope, receive, send)
        domain = domain_name(scope["path"].split("/")[1])
        method = scope["method"].lower()
        operation = f"{domain}.{method if method in {'post', 'get'} else 'request'}"
        parent = (
            dict(scope["headers"])
            .get(b"traceparent", b"")
            .decode("ascii", errors="ignore")
        )
        with domain_tracer().start_as_current_span(
            operation,
            attributes={"app.domain": domain},
            kind=trace.SpanKind.SERVER,
            context=TraceContextTextMapPropagator().extract({"traceparent": parent}),
            record_exception=False,
            set_status_on_exception=False,
        ) as span:
            started = time.monotonic()
            state = Outcome()
            token = _current.set(state)

            async def observed_send(message):
                if message["type"] == "http.response.start" and state.error is None:
                    state.status = message["status"]
                await send(message)

            try:
                await self.app(scope, receive, observed_send)
            except asyncio.CancelledError:
                state.status = 499
                raise
            except Exception as error:
                if state.error is None:
                    record_failure(error, 500)
                raise
            finally:
                _current.reset(token)
                status = state.status
                elapsed = time.monotonic() - started
                span.set_attribute("http.response.status_code", status)
                outcome = "success"
                fields = {
                    "operation": operation,
                    "status": status,
                    "durationMs": round(elapsed * 1000),
                }
                if status >= 500:
                    outcome = "failure"
                    span.set_status(trace.Status(trace.StatusCode.ERROR))
                    event_id = capture_failure(operation, span, state.error)
                    if event_id:
                        fields["sentry.event_id"] = event_id
                        span.set_attribute("sentry.event_id", event_id)
                elif status >= 400:
                    outcome = "cancelled" if status == 499 else "rejected"
                measure(domain, outcome, elapsed)
                log_event(
                    "error" if status >= 500 else "warn" if status >= 400 else "info",
                    domain,
                    CONTRACT["events"][outcome],
                    fields,
                )
