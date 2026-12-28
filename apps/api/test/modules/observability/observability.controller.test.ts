import * as assert from "node:assert/strict";
import { mock, test } from "node:test";
import { Module } from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import type { ApiErrorBody } from "../../../src/core/http/api-response";
import { RateLimitGuard } from "../../../src/core/http/rate-limit.guard";
import { ApiExceptionFilter } from "../../../src/core/http/exception.filter";
import { validationPipe } from "../../../src/core/http/validation.pipe";

test("web telemetry requires a valid session and validates the HTTP payload", async () => {
  process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
  process.env.BETTER_AUTH_SECRET ??= "observability-test-secret";
  const { AUTH } = await import("../../../src/core/auth/better-auth.js");
  const { SessionGuard } =
    await import("../../../src/core/auth/session.guard.js");
  const { ObservabilityModule } =
    await import("../../../src/modules/observability/observability.module.js");
  const { bindBrowserErrors } =
    await import("../../../src/modules/observability/observability.service.js");
  const capture = mock.fn();
  bindBrowserErrors(capture);
  @Module({
    imports: [ObservabilityModule],
    providers: [
      {
        provide: AUTH,
        useValue: {
          api: {
            getSession: async ({ headers }: { headers: Headers }) =>
              headers.get("cookie") === "better-auth.session_token=valid.sig"
                ? { user: { id: "user" } }
                : null,
          },
        },
      },
      { provide: APP_GUARD, useClass: SessionGuard },
      { provide: APP_GUARD, useClass: RateLimitGuard },
    ],
  })
  class TestApp {}
  const app = await NestFactory.create(TestApp, {
    logger: false,
    abortOnError: false,
  });
  app.useGlobalPipes(validationPipe);
  app.useGlobalFilters(new ApiExceptionFilter());
  const output = mock.method(console, "log", () => {});
  try {
    await app.listen(0, "127.0.0.1");
    const url = `${await app.getUrl()}/observability/web`;
    const request = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([
        {
          operation: "chatbot.get",
          status: 500,
          client: true,
          traceId: "1".repeat(32),
          spanId: "2".repeat(16),
          startTime: Date.now(),
          endTime: Date.now(),
        },
      ]),
    };
    assert.equal((await fetch(url, request)).status, 401);
    const authenticated = {
      ...request,
      headers: {
        ...request.headers,
        cookie: "better-auth.session_token=valid.sig",
      },
    };
    assert.equal((await fetch(url, authenticated)).status, 204);
    const failure = {
      operation: "jobs-scraper.get",
      eventId: "a".repeat(32),
      traceId: "b".repeat(32),
      spanId: "c".repeat(16),
      type: "GatewayError",
      status: 503,
    };
    const errorUrl = url + "-errors";
    const body = JSON.stringify(failure);
    assert.equal((await fetch(errorUrl, { ...request, body })).status, 401);
    for (const invalid of [
      { message: "private" },
      { operation: "jobs-scraper.private" },
      { type: "private" },
      { eventId: "0".repeat(32) },
      { status: 200 },
    ]) {
      const response = await fetch(errorUrl, {
        ...authenticated,
        body: JSON.stringify({ ...failure, ...invalid }),
      });
      assert.equal(response.status, 400);
    }
    assert.equal(capture.mock.callCount(), 0);
    assert.equal(
      (await fetch(errorUrl, { ...authenticated, body })).status,
      204,
    );
    assert.equal(capture.mock.callCount(), 1);
    assert.deepEqual(capture.mock.calls[0].arguments[0], failure);
    assert.equal(output.mock.callCount(), 0);
    const invalid = await fetch(url, {
      ...authenticated,
      body: JSON.stringify([
        { kind: "error", headers: { authorization: "secret" } },
      ]),
    });
    assert.equal(invalid.status, 400);
    const { error } = (await invalid.json()) as { error: ApiErrorBody };
    assert.equal(error.code, "VALIDATION_FAILED");
    assert.ok(
      error.details?.some(
        (detail) =>
          detail.field === "0.operation" && detail.code === "INVALID_TYPE",
      ),
    );
    assert.equal(
      (
        await fetch(url, {
          ...request,
          headers: {
            ...request.headers,
            cookie: "better-auth.session_token=expired.sig",
          },
        })
      ).status,
      401,
    );
    const publicUrl = `${url}-public`;
    assert.equal((await fetch(publicUrl, request)).status, 403);
    assert.equal(
      (
        await fetch(publicUrl, {
          ...request,
          headers: { ...request.headers, origin: "https://untrusted.example" },
        })
      ).status,
      403,
    );
    const anonymous = {
      ...request,
      headers: {
        ...request.headers,
        origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
      },
    };
    assert.equal((await fetch(publicUrl, anonymous)).status, 204);
    assert.equal(output.mock.callCount(), 0);
    assert.equal(
      (
        await fetch(publicUrl, {
          ...anonymous,
          body: JSON.stringify([
            {
              kind: "error",
              message: "bad",
              severity: "ERROR",
              headers: { cookie: "secret" },
            },
          ]),
        })
      ).status,
      400,
    );
  } finally {
    await app.close();
    mock.restoreAll();
  }
});
