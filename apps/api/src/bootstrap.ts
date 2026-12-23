import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { toNodeHandler } from "better-auth/node";
import { json } from "express";

import { AppModule } from "./app.module";
import { createAuth } from "./core/auth/better-auth";
import { env } from "./core/config/env";
import { PrismaService } from "./core/database/prisma/prisma.service";
import { requestTelemetry } from "./core/observability/request";

export async function bootstrap(local = false) {
  // Mount auth before body parsing because better-auth reads the raw request.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    abortOnError: false,
    logger: false,
  });
  if (local) app.enableShutdownHooks();

  // Browser requests authenticate with cross-origin session cookies.
  app.enableCors({ credentials: true, origin: env.WEB_ORIGIN, maxAge: 600 });

  if (local) app.use(requestTelemetry);
  app.use("/api/auth", toNodeHandler(createAuth(app.get(PrismaService))));
  app.use(json({ limit: "5mb" }));

  await app.listen(env.PORT);
  return app;
}
