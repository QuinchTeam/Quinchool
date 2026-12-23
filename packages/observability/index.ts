import {
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
  type Span,
  type SpanContext,
} from "@opentelemetry/api";
import {
  W3CTraceContextPropagator,
  hrTimeToMilliseconds,
} from "@opentelemetry/core";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  AlwaysOnSampler,
  TracerProvider,
  type ReadableSpan,
} from "@opentelemetry/sdk-trace";
import contract from "./contract.json" with { type: "json" };

export { contract };
export type Service = keyof typeof contract.services;
export type Level = "info" | "warn" | "error";

export function domain(name: string) {
  const aliases: Record<string, string> = contract.aliases;
  return contract.domains.includes(name)
    ? name
    : Object.hasOwn(aliases, name)
      ? aliases[name]
      : "application";
}

export function pageDomain(path: string) {
  return path === "/" ? "dashboard" : domain(path.split("/")[1]);
}

const authActions = new Set([
  "sign-in",
  "sign-up",
  "sign-out",
  "get-session",
  "update-user",
  "request-password-reset",
  "reset-password",
]);

export function requestName(path: string, method: string) {
  const [, segment, child, action] = path.split("/");
  const auth = segment === "api" && child === "auth";
  const feature = auth
    ? action === "update-user"
      ? "profile"
      : "auth"
    : segment === "text-generation" && child === "prompt-enhancements"
      ? "prompt-enhancer"
      : domain(segment);
  const verb =
    auth && authActions.has(action)
      ? action
      : /^(get|put|post|patch|delete|head|options)$/i.test(method)
        ? method.toLowerCase()
        : "request";
  return `${feature}.${verb}`;
}

export function outcome(status: number) {
  return status === 499
    ? "cancelled"
    : status >= 500
      ? "failure"
      : status >= 400
        ? "rejected"
        : "success";
}

export function errorStatus(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") return 499;
  const status =
    error && typeof error === "object" && "status" in error
      ? error.status
      : undefined;
  return typeof status === "number" && status >= 400 && status <= 599
    ? status
    : 500;
}

export function safeError(name: string, error: unknown) {
  const safe = new Error(`${name} failed`);
  if (error instanceof Error) {
    if (/^[a-zA-Z]+(?:Error|Exception)$/.test(error.name))
      safe.name = error.name;
    const frames = error.stack
      ?.split("\n")
      .slice(1)
      .filter((line) => /^\s*at |@https?:/.test(line));
    if (frames?.length)
      safe.stack = [
        `${safe.name}: ${safe.message}`,
        ...frames.map((line) => line.replace(/[?#].*/, "")),
      ].join("\n");
  }
  return safe;
}

export function errorContext(
  service: Service,
  operation: string,
  span: SpanContext,
) {
  return {
    tags: {
      service: contract.services[service],
      operation,
      "app.domain": domain(operation.split(".")[0]),
    },
    contexts: { trace: { trace_id: span.traceId, span_id: span.spanId } },
  };
}

const propagator = new W3CTraceContextPropagator();
export function parentContext(traceparent?: string) {
  return propagator.extract(
    ROOT_CONTEXT,
    { traceparent },
    {
      keys: () => ["traceparent"],
      get: (carrier, key) =>
        key === "traceparent" ? carrier.traceparent : undefined,
    },
  );
}

export function traceHeader(span: Span) {
  const { traceId, spanId, traceFlags } = span.spanContext();
  return `00-${traceId}-${spanId}-0${traceFlags & 1}`;
}

// Only code-defined operations and numeric status cross the browser boundary.
export type BrowserSpan = {
  operation: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  startTime: number;
  endTime: number;
  status: number;
  client: boolean;
  eventId?: string;
  validationErrors?: number;
  partialFailure?: boolean;
};

export function browserRecord(span: ReadableSpan): BrowserSpan {
  const { traceId, spanId } = span.spanContext();
  return {
    operation: span.name,
    traceId,
    spanId,
    parentSpanId: span.parentSpanContext?.spanId,
    startTime: hrTimeToMilliseconds(span.startTime),
    endTime: hrTimeToMilliseconds(span.endTime),
    status: Number(span.attributes["http.response.status_code"] ?? 200),
    client: span.kind === SpanKind.CLIENT,
    validationErrors: span.attributes["validation.error_count"] as
      | number
      | undefined,
    partialFailure: span.attributes["flow.partial_failure"] as
      | boolean
      | undefined,
    eventId: span.attributes["sentry.event_id"] as string | undefined,
  };
}

export function createTracer(
  service: Service,
  onEnd: (span: ReadableSpan) => void,
) {
  const resource = resourceFromAttributes({
    "service.name": contract.services[service],
  });
  const provider = new TracerProvider({
    resource,
    sampler: new AlwaysOnSampler(),
    spanProcessors: [
      { onStart() {}, onEnd, async shutdown() {}, async forceFlush() {} },
    ],
  });
  return provider.getTracer(contract.scope);
}

export function start(
  tracer: ReturnType<typeof createTracer>,
  operation: string,
  kind: SpanKind,
  parent?: Span | string,
) {
  return tracer.startSpan(
    operation,
    {
      kind,
      attributes: { "app.domain": domain(operation.split(".")[0]) },
    },
    typeof parent === "object"
      ? trace.setSpan(ROOT_CONTEXT, parent)
      : parentContext(parent),
  );
}

export function finish(span: Span, status: number, eventId?: string) {
  span.setAttribute("http.response.status_code", status);
  if (eventId) span.setAttribute("sentry.event_id", eventId);
  if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
  span.end();
}
