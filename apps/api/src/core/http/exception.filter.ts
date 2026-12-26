import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
} from "@nestjs/common";
import type { Response } from "express";
import type { ApiErrorBody, ApiErrorPayload } from "./api-response";

import { getAiErrorResponse } from "../../shared/clients/ai/ai-client.errors";
import { recordFailure } from "@quinchool/observability/server";

// Derive codes from HTTP status when a Nest exception has no explicit code.
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    if (!(exception instanceof HttpException)) {
      recordFailure(exception, 500);
      response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Something went wrong. Please try again.",
        },
      });
      return;
    }

    const status = exception.getStatus();
    if (status >= 500) recordFailure(exception, status);
    if (status === 429 && !response.hasHeader("Retry-After"))
      response.setHeader("Retry-After", "60");
    const malformed =
      status === 400 &&
      (exception.cause instanceof SyntaxError ||
        exception.cause instanceof URIError);
    const { meta, ...error } = toPayload(
      malformed ? "Malformed request." : exception.getResponse(),
      status,
    );

    response.status(status).json(meta ? { error, meta } : { error });
  }
}

function toPayload(body: unknown, status: number): ApiErrorPayload {
  const code = HttpStatus[status] ?? "HTTP_ERROR";

  if (typeof body === "string") return { code, message: body };

  const fields = (body ?? {}) as Partial<ApiErrorPayload> & {
    message?: string | string[];
  };
  const message = Array.isArray(fields.message)
    ? fields.message.join(", ")
    : fields.message;

  return {
    code: fields.code ?? code,
    message: message ?? "Request failed.",
    ...(fields.details && { details: fields.details }),
    ...(fields.meta && { meta: fields.meta }),
  } satisfies ApiErrorBody & Pick<ApiErrorPayload, "meta">;
}

// Keep provider status and wording instead of replacing failures with a generic 500.
export function toHttpException(
  error: unknown,
  fallback: ApiErrorPayload,
): HttpException {
  if (error instanceof HttpException) return error;
  const response = getAiErrorResponse(error);
  return response
    ? new HttpException(response.body, response.status, { cause: error })
    : new InternalServerErrorException(fallback, { cause: error });
}
