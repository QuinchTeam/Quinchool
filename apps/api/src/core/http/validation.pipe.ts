import {
  BadRequestException,
  StandardSchemaValidationPipe,
} from "@nestjs/common";
import type { ApiErrorPayload } from "./api-response";

export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) =>
    new BadRequestException({
      code: "VALIDATION_FAILED",
      message: issues[0]?.message ?? "Invalid request",
      details: issues.map((issue) => {
        const field = issue.path
          ?.map((part) => String(typeof part === "object" ? part.key : part))
          .join(".");
        return {
          ...(field && { field }),
          code:
            "code" in issue && typeof issue.code === "string"
              ? issue.code.toUpperCase()
              : "INVALID_VALUE",
          message: issue.message,
        };
      }),
    } satisfies ApiErrorPayload),
});
