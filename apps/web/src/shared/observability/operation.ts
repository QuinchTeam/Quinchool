import { SpanKind, type Span } from "@opentelemetry/api";
import {
  errorContext,
  errorStatus,
  finish,
  requestName,
  safeError,
  start,
  traceHeader,
} from "@quinchool/observability";
import { captureException, isInitialized } from "@sentry/browser";
import { apiUrl, ApiError } from "../clients/http";
import { isAbortedConnectionError } from "../utils/is-aborted-connection-error";
import { tracer } from "./telemetry";

export { pageDomain } from "@quinchool/observability";

const captured = new WeakSet<Error>();

class GatewayError extends Error {
  readonly name = "GatewayError";

  constructor(readonly status: number) {
    super();
  }
}

function report(operation: string, error: unknown, span: Span) {
  // The API owns HTTP failures it returns. The browser owns failures before a response arrives and gateway errors.
  if (
    error instanceof ApiError ||
    isAbortedConnectionError(error) ||
    errorStatus(error) < 500
  )
    return;
  if (!isInitialized()) return;
  if (error instanceof Error) {
    if (captured.has(error)) return;
    captured.add(error);
  }
  const context = errorContext("browser", operation, span.spanContext());
  if (error instanceof GatewayError)
    Object.assign(context.tags, { "http.status_code": error.status });
  return captureException(safeError(operation, error), context);
}

export function captureOperationError(operation: string, error: unknown) {
  if (error instanceof Error && captured.has(error)) return;
  const span = start(tracer, operation, SpanKind.INTERNAL);
  finish(span, errorStatus(error), report(operation, error, span));
}

// Only inherit synchronous dispatch. Concurrent promises must never borrow another user's span.
let current: Span | undefined;
export async function observeOperation<T>(
  operation: string,
  run: (span: Span) => Promise<T>,
  kind = SpanKind.INTERNAL,
): Promise<T> {
  const parent = current;
  const span = start(tracer, operation, kind, parent);
  try {
    let pending: Promise<T>;
    current = span;
    try {
      pending = run(span);
    } finally {
      current = parent;
    }
    const result = await pending;
    const gatewayFailure =
      kind === SpanKind.CLIENT &&
      result instanceof Response &&
      result.status >= 500 &&
      !result.headers.get("content-type")?.startsWith("application/json");
    finish(
      span,
      result instanceof Response ? result.status : 200,
      gatewayFailure
        ? report(operation, new GatewayError(result.status), span)
        : undefined,
    );
    return result;
  } catch (error) {
    const status = isAbortedConnectionError(error) ? 499 : errorStatus(error);
    finish(span, status, parent ? undefined : report(operation, error, span));
    throw error;
  }
}

export const apiFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== new URL(apiUrl("/")).origin) return fetch(input, init);
  const method =
    init?.method ?? (input instanceof Request ? input.method : "GET");
  return observeOperation(
    requestName(url.pathname, method),
    async (span) => {
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      headers.set("traceparent", traceHeader(span));
      return fetch(input, { ...init, headers });
    },
    SpanKind.CLIENT,
  );
};
