import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { toNodeHandler } from "better-auth/node";
import { json } from "express";

import { AppModule } from "./app.module";
import { boundedAuth } from "./core/auth/auth.handler";
import { AUTH, type Auth } from "./core/auth/better-auth";
import { env } from "./core/config/env";
import {
  RateLimitGuard,
  type RateLimitBindings,
} from "./core/http/rate-limit.guard";
import { requestFormat } from "./core/http/request.middleware";
import { requestTelemetry } from "./core/observability/request";

export async function bootstrap(bindings?: RateLimitBindings) {
  // Mount auth before body parsing because better-auth reads the raw request.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    abortOnError: false,
    logger: false,
  });
  if (!bindings) {
    app.enableShutdownHooks();
    app.use(requestTelemetry);
  }

  app.useSecurityHeaders();
  app.enableCsrfProtection({ trustedOrigins: [env.WEB_ORIGIN] });
  // Browser requests authenticate with cross-origin session cookies.
  app.enableCors({
    credentials: true,
    origin: env.WEB_ORIGIN,
    exposedHeaders: ["Retry-After"],
    maxAge: 600,
  });

  const limits = app.get(RateLimitGuard);
  if (bindings) limits.bind(bindings);
  app.use(limits.middleware);
  app.use(
    "/api/auth",
    limits.auth,
    toNodeHandler(boundedAuth(app.get<Auth>(AUTH))),
  );
  app.use(requestFormat);
  app.use(json({ limit: "5mb" }));

  await app.listen(env.PORT);
  return app;
}
