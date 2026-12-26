import { Controller, Get, Module, Post } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { Request, Response, NextFunction } from "express";
import * as assert from "node:assert/strict";
import { test } from "node:test";
import { requestFormat } from "../../../src/core/http/request.middleware";
import { ApiExceptionFilter } from "../../../src/core/http/exception.filter";
import {
  Quota,
  RateLimitGuard,
  type RateLimitBindings,
} from "../../../src/core/http/rate-limit.guard";

@Controller()
class LimitsController {
  @Post("scans")
  @Quota("SCAN_LIMIT")
  scan() {
    return {};
  }

  @Post("telemetry")
  @Quota("PUBLIC_TELEMETRY_LIMIT")
  relay() {
    return {};
  }

  @Get("health")
  health() {
    return {};
  }
}

@Module({
  controllers: [LimitsController],
  providers: [
    RateLimitGuard,
    { provide: APP_GUARD, useExisting: RateLimitGuard },
  ],
})
class LimitsModule {}

const origin = "https://web.example.org";

async function start(bindings?: RateLimitBindings) {
  const app = await NestFactory.create<NestExpressApplication>(LimitsModule, {
    logger: false,
    abortOnError: false,
  });
  app.useSecurityHeaders();
  app.enableCsrfProtection({ trustedOrigins: [origin] });
  app.useGlobalFilters(new ApiExceptionFilter());
  const limits = app.get(RateLimitGuard);
  if (bindings) limits.bind(bindings);
  app.use(limits.middleware);
  app.use(requestFormat);
  app.use("/api/auth", limits.auth, (_request: Request, response: Response) =>
    response.sendStatus(204),
  );
  app.use(
    (
      request: Request & { userId?: string },
      _response: Response,
      next: NextFunction,
    ) => {
      if (request.path === "/scans") request.userId = "signed-in";
      next();
    },
  );
  await app.listen(0, "127.0.0.1");
  return app;
}

test("rejections carry security headers, limits apply per policy, and local clients cannot spoof the tracker", async () => {
  const app = await start();
  try {
    const base = await app.getUrl();
    const post = (path: string, index: number) =>
      fetch(base + path, {
        method: "POST",
        headers: {
          origin,
          "sec-fetch-site": "cross-site",
          "cf-connecting-ip": "192.0.2." + index,
          "x-quinchool-client-ip": "fake-" + index,
        },
      });
    const unsupported = await fetch(base + "/scans", {
      method: "POST",
      body: "text",
    });
    assert.equal(unsupported.status, 415);
    const crossSite = await fetch(base + "/scans", {
      method: "POST",
      headers: {
        origin: "https://other.example.org",
        "sec-fetch-site": "cross-site",
      },
    });
    assert.equal(crossSite.status, 403);
    assert.equal(crossSite.headers.get("x-content-type-options"), "nosniff");
    for (const [path, limit] of [
      ["/scans", 6],
      ["/telemetry", 20],
      ["/api/auth/sign-in/email", 12],
    ] as const) {
      for (let i = 0; i < limit; i++)
        assert.equal((await post(path, i)).ok, true);
      const rejected = await post(path, limit);
      assert.equal(rejected.status, 429);
      assert.equal(rejected.headers.get("retry-after"), "60");
    }
    assert.equal((await fetch(base + "/api/auth/get-session")).status, 204);
  } finally {
    await app.close();
  }
});

test("Worker uses the edge address before authentication and a verified user for scan quota", async () => {
  const calls: string[] = [];
  const binding = (name: string) => ({
    async limit({ key }: { key: string }) {
      calls.push(name + ":" + key);
      return { success: name !== "scan" };
    },
  });
  const app = await start({
    API_LIMIT: binding("api"),
    AUTH_LIMIT: binding("auth"),
    SCAN_LIMIT: binding("scan"),
    AI_LIMIT: binding("ai"),
    TELEMETRY_LIMIT: binding("relay"),
    PUBLIC_TELEMETRY_LIMIT: binding("public"),
  });
  try {
    const base = await app.getUrl();
    assert.equal((await fetch(base + "/health")).status, 200);
    const response = await fetch(base + "/scans", {
      method: "POST",
      headers: {
        "cf-connecting-ip": "192.0.2.1",
        "x-quinchool-client-ip": "fake",
      },
    });
    assert.equal(response.status, 429);
    assert.deepEqual(calls, ["api:192.0.2.1", "scan:signed-in"]);
  } finally {
    await app.close();
  }
});
