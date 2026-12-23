import { env } from "../../../core/config/env";
import { observeDomain, traceparent } from "@quinchool/observability/server";
import {
  AI_ERROR_CODES,
  type AiErrorResponse,
  AiServiceError,
} from "./ai-client.errors";

const AI_SERVICE_TIMEOUT_MS = 300_000;

// Only readiness probes are retried. A scan or generation POST may already have started.
async function post(path: string, body: unknown): Promise<Response> {
  const signal = AbortSignal.timeout(AI_SERVICE_TIMEOUT_MS);
  const headers = new Headers({ "Content-Type": "application/json" });
  const parent = traceparent();
  if (parent) headers.set("traceparent", parent);
  if (env.AI_SERVICE_URL.startsWith("https://")) {
    if (!env.MODAL_PROXY_TOKEN) throw new Error("Missing Modal proxy token");
    headers.set("Authorization", `Bearer ${env.MODAL_PROXY_TOKEN}`);
    for (let attempt = 0; ; attempt++) {
      const probe = await fetch(`${env.AI_SERVICE_URL}/health`, {
        headers,
        signal,
        redirect: "error",
      });
      await probe.body?.cancel();
      if (probe.ok) break;
      if (probe.status !== 503 || attempt >= 7)
        throw new Error("AI service unavailable");
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(500 * 2 ** attempt, 5000)),
      );
    }
  }
  return fetch(`${env.AI_SERVICE_URL}${path}`, {
    method: "POST",
    headers,
    signal,
    redirect: "error",
    body: JSON.stringify(body),
  });
}

type AiStreamEvent<T> =
  | { type: "step"; step: string; count: number | null }
  | { type: "result"; result: T }
  | { type: "error"; error: string; status: number };

// For NDJSON endpoints: step lines go to onStep, the result line resolves, an error line throws.
export async function streamAiService<T>(
  path: string,
  body: unknown,
  fallback: string,
  onStep: (step: string, count: number | null) => Promise<void>,
): Promise<T> {
  return observeDomain("ai.request", async () => {
    let response: Response;

    try {
      response = await post(path, body);
    } catch (error) {
      throw new AiServiceError({
        cause: error,
        code: AI_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: "The AI service is unreachable.",
        status: 503,
      });
    }

    if (!response.ok || !response.body) {
      throw new AiServiceError({
        code: AI_ERROR_CODES.PROVIDER_ERROR,
        message: fallback,
        status: response.status,
      });
    }

    const decoder = new TextDecoder();
    let buffer = "";

    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines.filter(Boolean)) {
        const event = JSON.parse(line) as AiStreamEvent<T>;

        if (event.type === "result") return event.result;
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
    throw new AiServiceError({
      code: AI_ERROR_CODES.PROVIDER_ERROR,
      message: fallback,
      status: 502,
    });
  });
}

export async function callAiService<T>(
  path: string,
  body: unknown,
  fallback: string,
): Promise<T> {
  return observeDomain("ai.request", async () => {
    let response: Response;

    try {
      response = await post(path, body);
    } catch (error) {
      throw new AiServiceError({
        cause: error,
        code: AI_ERROR_CODES.SERVICE_UNAVAILABLE,
        message: "The AI service is unreachable.",
        status: 503,
      });
    }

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

    return responseBody as T;
  });
}
