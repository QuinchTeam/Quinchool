import { AsyncLocalStorage } from "node:async_hooks";
import { SpanKind, SpanStatusCode, trace, type Span } from "@opentelemetry/api";
import {
  contract,
  createTracer,
  domain,
  errorContext,
  errorStatus,
  finish,
  parentContext,
  safeError,
  start,
  traceHeader,
  type Level,
  type Service,
} from "./index.js";
import { Batch } from "./signals.js";
export { Batch };

type Capture = (
  error: Error,
  context: ReturnType<typeof errorContext>,
) => string | undefined;
type Scope = {
  span: Span;
  batch: Batch;
  tracer: ReturnType<typeof createTracer>;
  request: { span: Span; scanId?: string; error?: unknown; status?: number };
};

const active = new AsyncLocalStorage<Scope>();

export function traceparent() {
  const current = active.getStore();
  return current && traceHeader(current.span);
}

export function recordFailure(error: unknown, status = errorStatus(error)) {
  const current = active.getStore();
  if (!current) return;
  current.request.status = status;
  if (status >= 500) current.request.error ??= error;
}

type Fields = Record<string, string | number>;
const scanIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const options: Record<string, string[]> = contract.domainOptions;
const operations = new Set(Object.values(contract.aiOperations));
const counts = new Set(contract.domainCounts);

export function recordRoute(method: string, template: unknown) {
  const current = active.getStore();
  if (
    !current ||
    typeof template !== "string" ||
    template.length > 160 ||
    !/^(?:\/(?:[a-z][a-z0-9-]*|:[a-z][a-zA-Z0-9]*))+$/.test(template)
  )
    return;
  current.request.span.setAttribute("http.route", template);
  if (/^(?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)$/.test(method))
    current.request.span.setAttribute("http.request.method", method);
}

export function recordScan(scanId: string, parent?: string) {
  const current = active.getStore();
  if (!current || !scanIdPattern.test(scanId)) return;
  current.request.scanId = scanId;
  current.request.span.setAttribute("scanId", scanId);
  if (current.span !== current.request.span)
    current.span.setAttribute("scanId", scanId);
  const link = parent && trace.getSpanContext(parentContext(parent));
  if (link && link.traceId !== current.span.spanContext().traceId)
    current.span.addLink({ context: link });
}

function safeFields(fields: Fields) {
  const attributes: Fields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "number") {
      if (counts.has(key) && Number.isSafeInteger(value) && value >= 0)
        attributes[key] = value;
    } else if (
      typeof value === "string" &&
      ((key === "scanId" && scanIdPattern.test(value)) ||
        (key === "errorType" && /^[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(value)) ||
        (key === "operation" && operations.has(value)) ||
        (Object.hasOwn(options, key) && options[key].includes(value)))
    )
      attributes[key] = value;
  }
  return attributes;
}

function markFailure(span: Span, error: unknown) {
  const type =
    error instanceof Error && /^[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(error.name)
      ? error.name
      : "Error";
  span.setAttribute("error.type", type);
  span.addEvent("exception", { "exception.type": type });
}

export function domainLog(
  level: Level,
  event: string,
  fields: Record<string, string | number> = {},
) {
  const current = active.getStore();
  if (!current) return;
  const attributes: Fields = {
    "app.domain": domain(String(fields.domain)),
    ...safeFields(fields),
  };
  if (current.request.scanId) attributes.scanId = current.request.scanId;
  current.batch.log(level, event, attributes, current.span.spanContext());
}

export async function observeDomain<T>(
  name: string,
  run: () => Promise<T>,
  fields: Fields = {},
): Promise<T> {
  const current = active.getStore();
  if (!current) return run();
  const kind =
    name === "jobs-scraper.enqueue"
      ? SpanKind.PRODUCER
      : name === "ai.request" || name === "ai.readiness"
        ? SpanKind.CLIENT
        : SpanKind.INTERNAL;
  const span = start(current.tracer, name, kind, current.span);
  span.setAttributes(safeFields(fields));
  if (name === "jobs-scraper.enqueue")
    span.setAttribute("messaging.operation.type", "send");
  if (current.request.scanId)
    span.setAttribute("scanId", current.request.scanId);
  try {
    const value = await active.run({ ...current, span }, run);
    finish(span, value instanceof Response ? value.status : 200);
    return value;
  } catch (error) {
    const status = errorStatus(error);
    if (status >= 500 || (kind === SpanKind.CLIENT && status !== 499)) {
      markFailure(span, error);
      span.setStatus({ code: SpanStatusCode.ERROR });
    }
    finish(span, status);
    throw error;
  }
}

export type Options = {
  service: Exclude<Service, "browser" | "ai">;
  name: string;
  parent?: string;
  queue?: boolean;
  scanId?: string;
  capture?: Capture;
  waitUntil?: (promise: Promise<void>) => void;
};

// A single owner finalizes HTTP, streaming and queue work, including handled failures.
export function boundary<T>(
  options: Options,
  run: (end: (status: number, error?: unknown) => void) => T,
): T {
  const { service, name, parent, queue, capture, waitUntil } = options;
  const batch = new Batch(service);
  const tracer = createTracer(service, (span) => batch.spans.push(span));
  const span = start(
    tracer,
    name,
    queue ? SpanKind.CONSUMER : SpanKind.SERVER,
    parent,
  );
  if (queue) span.setAttribute("messaging.operation.type", "process");
  const scope: Scope = { tracer, span, batch, request: { span } };
  let done = false;
  function end(status: number, error?: unknown) {
    if (done) return;
    done = true;
    const code = status >= 500 ? status : (scope.request.status ?? status);
    if (code >= 500) markFailure(span, error ?? scope.request.error);
    let eventId: string | undefined;
    if (code >= 500 && capture) {
      eventId = capture(
        safeError(name, error ?? scope.request.error),
        errorContext(service, name, span.spanContext()),
      );
    }
    finish(span, code, eventId);
    batch.summary(batch.spans[batch.spans.length - 1]);
    const delivery = batch.flush().catch(() => {});
    waitUntil?.(delivery);
  }
  return active.run(scope, () => {
    if (options.scanId) recordScan(options.scanId);
    return run(end);
  });
}

export function observeRequest<T>(options: Options, run: () => Promise<T>) {
  return boundary(options, async (end) => {
    try {
      const result = await run();
      end(result instanceof Response ? result.status : 200);
      return result;
    } catch (error) {
      end(errorStatus(error), error);
      throw error;
    }
  });
}
