import { env } from "../../../core/config/env";
import { contract } from "@quinchool/observability";
import {
  domainLog,
  observeDomain,
  traceparent,
} from "@quinchool/observability/server";
import {
  AI_ERROR_CODES,
  type AiErrorResponse,
  AiReadinessError,
  AiServiceError,
  AiStreamInterruptedError,
} from "./ai-client.errors";

type AiPath = keyof typeof contract.aiOperations;
const AI_SERVICE_TIMEOUT_MS = 300_000;
const AI_READINESS_TIMEOUT_MS = 60_000;

// Only readiness probes are retried. A scan or generation POST may already have started.
async function post(path: AiPath, body: unknown): Promise<Response> {
  const signal = AbortSignal.timeout(AI_SERVICE_TIMEOUT_MS);
  const headers = new Headers({ "Content-Type": "application/json" });
  const parent = traceparent();
  if (parent) headers.set("traceparent", parent);
  if (env.AI_SERVICE_URL.startsWith("https://")) {
    if (!env.MODAL_PROXY_TOKEN) throw new Error("Missing Modal proxy token");
    headers.set("Authorization", `Bearer ${env.MODAL_PROXY_TOKEN}`);
    await observeDomain(
      "ai.readiness",
      async () => {
        const probeHeaders = new Headers(headers);
        const probeParent = traceparent();
        if (probeParent) probeHeaders.set("traceparent", probeParent);
        const readyBy = Date.now() + AI_READINESS_TIMEOUT_MS;
        const probeSignal = AbortSignal.timeout(AI_READINESS_TIMEOUT_MS);
        for (let attempt = 0; ; attempt++) {
          const probe = await fetch(`${env.AI_SERVICE_URL}/health`, {
            headers: probeHeaders,
            signal: probeSignal,
            redirect: "error",
          });
          await probe.body?.cancel().catch(() => undefined);
          if (probe.ok) break;
          const delay = Math.min(500 * 2 ** attempt, 5000);
          if (probe.status !== 503 || Date.now() + delay >= readyBy)
            throw new Error("AI service unavailable");
          if (attempt === 0)
            domainLog("warn", "ai.readiness.retry", {
              domain: "ai",
              operation: contract.aiOperations[path],
            });
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      },
      { operation: contract.aiOperations[path] },
    ).catch((cause: unknown) => {
      throw new AiReadinessError(cause);
    });
  }
  return fetch(`${env.AI_SERVICE_URL}${path}`, {
    method: "POST",
    headers,
    signal,
    redirect: "error",
    body: JSON.stringify(body),
  });
}

async function request(path: AiPath, body: unknown) {
  try {
    return await post(path, body);
  } catch (error) {
    if (error instanceof AiServiceError) throw error;
    throw new AiServiceError({
      cause: error,
      code: AI_ERROR_CODES.SERVICE_UNAVAILABLE,
      message: "The AI service is unreachable.",
      status: 503,
    });
  }
}

type AiStreamEvent<T> =
  | { type: "step"; step: string; count: number | null }
  | { type: "checkpoint"; result: T }
  | { type: "result"; result: T }
  | { type: "error"; error: string; status: number };

async function* readChunks(body: NonNullable<Response["body"]>) {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } catch (cause) {
    throw new AiStreamInterruptedError(cause);
  } finally {
    // Closing an already disconnected stream must not replace a complete result.
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

// For NDJSON endpoints: step lines go to onStep, the result line resolves, an error line throws.
export async function streamAiService<T>(
  path: AiPath,
  body: unknown,
  fallback: string,
  onStep: (step: string, count: number | null) => Promise<void>,
  onCheckpoint?: (result: T) => void,
): Promise<T> {
  return observeDomain(
    "ai.request",
    async () => {
      const response = await request(path, body);

      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new AiServiceError({
          code: AI_ERROR_CODES.PROVIDER_ERROR,
          message: fallback,
          status: response.ok ? 502 : response.status,
        });
      }

      const decoder = new TextDecoder();
      let buffer = "";

      for await (const chunk of readChunks(response.body)) {
        const lines = decoder.decode(chunk, { stream: true }).split("\n");
        const tail = lines.pop() ?? "";
        if (!lines.length) {
          buffer += tail;
          continue;
        }
        lines[0] = buffer + lines[0];
        buffer = tail;

        for (const line of lines.filter(Boolean)) {
          const event = JSON.parse(line) as AiStreamEvent<T>;

          if (event.type === "result") return event.result;
          if (event.type === "checkpoint") {
            onCheckpoint?.(event.result);
            continue;
          }
          if (event.type === "error") {
            throw new AiServiceError({
              code:
                event.status === 429
                  ? AI_ERROR_CODES.RATE_LIMIT
                  : AI_ERROR_CODES.PROVIDER_ERROR,
              message: event.error,
              status: event.status,
            });
          }
          await onStep(event.step, event.count);
        }
      }

      // Stream closed without a result: the AI service crashed or was cut off.
      throw new AiStreamInterruptedError();
    },
    { operation: contract.aiOperations[path] },
  );
}

export async function callAiService<T>(
  path: AiPath,
  body: unknown,
  fallback: string,
): Promise<T> {
  return observeDomain(
    "ai.request",
    async () => {
      const response = await request(path, body);

      const responseBody: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const failure = (responseBody ?? {}) as Partial<AiErrorResponse>;

        throw new AiServiceError({
          code:
            failure.code === AI_ERROR_CODES.RATE_LIMIT
              ? AI_ERROR_CODES.RATE_LIMIT
              : AI_ERROR_CODES.PROVIDER_ERROR,
          message: failure.error ?? fallback,
          providerId: failure.providerId,
          providerModelId: failure.providerModelId,
          status: response.status,
        });
      }

      if (responseBody === null)
        throw new AiServiceError({
          code: AI_ERROR_CODES.PROVIDER_ERROR,
          message: fallback,
          status: 502,
        });
      return responseBody as T;
    },
    { operation: contract.aiOperations[path] },
  );
}
