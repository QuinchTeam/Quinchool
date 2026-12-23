import { requestName } from "@quinchool/observability";
import { boundary } from "@quinchool/observability/server";
import type { NextFunction, Request, Response } from "express";

// Worker requests are already wrapped at the fetch boundary.
export function requestTelemetry(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  if (request.path.startsWith("/observability/") || request.path === "/health")
    return next();
  boundary(
    {
      service: "api",
      name: requestName(request.path, request.method),
      parent:
        typeof request.headers.traceparent === "string"
          ? request.headers.traceparent
          : undefined,
    },
    (end) => {
      response.once("finish", () => end(response.statusCode));
      response.once("close", () =>
        end(response.writableFinished ? response.statusCode : 499),
      );
      next();
    },
  );
}
