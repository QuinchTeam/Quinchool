import type { ApiErrorPayload } from "../../../core/http/api-response";

export const AI_ERROR_CODES = {
  PROVIDER_ERROR: "provider_error",
  RATE_LIMIT: "rate_limit",
  SERVICE_UNAVAILABLE: "service_unavailable",
} as const;

export type AiErrorCode = (typeof AI_ERROR_CODES)[keyof typeof AI_ERROR_CODES];

export interface AiErrorResponse {
  code: AiErrorCode;
  error: string;
  providerId?: string;
  providerModelId?: string;
}

export class AiServiceError extends Error {
  code: AiErrorCode;
  providerId?: string;
  providerModelId?: string;
  status: number;

  constructor({
    cause,
    code,
    message,
    providerId,
    providerModelId,
    status,
  }: {
    cause?: unknown;
    code: AiErrorCode;
    message: string;
    providerId?: string;
    providerModelId?: string;
    status: number;
  }) {
    super(message, { cause });
    this.name = "AiServiceError";
    this.code = code;
    this.providerId = providerId;
    this.providerModelId = providerModelId;
    this.status = status;
  }
}

export class AiReadinessError extends AiServiceError {
  constructor(cause?: unknown) {
    super({
      cause,
      code: AI_ERROR_CODES.SERVICE_UNAVAILABLE,
      message: "The AI service isn't ready. Try again in a moment.",
      status: 503,
    });
    this.name = "AiReadinessError";
  }
}

export class AiStreamInterruptedError extends AiServiceError {
  constructor(cause?: unknown) {
    super({
      cause,
      code: AI_ERROR_CODES.SERVICE_UNAVAILABLE,
      message: "The AI connection closed before the scan finished. Try again.",
      status: 502,
    });
    this.name = "AiStreamInterruptedError";
  }
}

export function getAiErrorResponse(
  error: unknown,
): { body: ApiErrorPayload; status: number } | null {
  if (!(error instanceof AiServiceError)) {
    return null;
  }

  return {
    body: {
      code: `AI_${error.code.toUpperCase()}`,
      message: error.message,
      ...(error.providerId && {
        meta: {
          providerId: error.providerId,
          providerModelId: error.providerModelId,
        },
      }),
    },
    status: error.status,
  };
}
