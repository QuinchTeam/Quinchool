import { AsyncLocalStorage } from "node:async_hooks";
import { SpanKind, type Span } from "@opentelemetry/api";
import {
  createTracer,
  domain,
  errorContext,
  errorStatus,
  finish,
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
  request: { error?: unknown; status?: number };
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

export function domainLog(
  level: Level,
  event: string,
  fields: Record<string, string | number> = {},
) {
  const current = active.getStore();
  if (!current) return;
  const attributes: Record<string, string | number> = {
    "app.domain": domain(String(fields.domain)),
  };
  for (const [key, value] of Object.entries(fields)) {
    if (
      typeof value === "number" ||
      (key === "scanId" && /^[a-f0-9-]{36}$/i.test(value)) ||
      (key === "errorType" && /^[a-zA-Z]{1,64}$/.test(value))
    )
      attributes[key] = value;
  }
  current.batch.log(level, event, attributes, current.span.spanContext());
}

export async function observeDomain<T>(
  name: string,
  run: () => Promise<T>,
): Promise<T> {
  const current = active.getStore();
  if (!current) return run();
  const span = start(
    current.tracer,
    name,
    name === "ai.request" ? SpanKind.CLIENT : SpanKind.INTERNAL,
    current.span,
  );
  try {
    const value = await active.run({ ...current, span }, run);
    finish(span, value instanceof Response ? value.status : 200);
    return value;
  } catch (error) {
    finish(span, errorStatus(error));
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
  if (options.scanId && /^[a-f0-9-]{36}$/i.test(options.scanId))
    span.setAttribute("scanId", options.scanId);
  const scope: Scope = { tracer, span, batch, request: {} };
  let done = false;
  function end(status: number, error?: unknown) {
    if (done) return;
    done = true;
    const code = scope.request.status ?? status;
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
  return active.run(scope, () => run(end));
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
