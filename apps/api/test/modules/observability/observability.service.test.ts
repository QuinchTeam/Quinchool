import * as assert from "node:assert/strict";
import { mock, test } from "node:test";
import { HttpException } from "@nestjs/common";
import { Batch } from "@quinchool/observability/server";
import { webTelemetrySchema } from "../../../src/modules/observability/observability.contract";
import { ObservabilityService } from "../../../src/modules/observability/observability.service";

const span = {
  operation: "chatbot.get",
  traceId: "1".repeat(32),
  spanId: "2".repeat(16),
  startTime: Date.now() - 100,
  endTime: Date.now(),
  status: 200,
  client: true,
};

test("browser telemetry allows only known fields, safe names and bounded time ranges", () => {
  assert.ok(webTelemetrySchema.safeParse([span]).success);
  for (const bad of [
    { headers: { authorization: "private" } },
    { traceId: "0".repeat(32) },
    { endTime: 1 },
    { operation: "chatbot.private" },
    { operation: "private.get" },
    { status: 600 },
  ])
    assert.equal(
      webTelemetrySchema.safeParse([{ ...span, ...bad }]).success,
      false,
    );
  assert.equal(
    webTelemetrySchema.safeParse(Array(51).fill(span)).success,
    false,
  );
  const batch = new Batch("browser");
  batch.browser({ ...span, parentSpanId: "3".repeat(16) }, false);
  const record = batch.spans[0];
  assert.equal(record.spanContext().traceId, span.traceId);
  assert.equal(record.spanContext().spanId, span.spanId);
  assert.equal(record.parentSpanContext?.spanId, "3".repeat(16));
  assert.equal(record.attributes["app.telemetry.authenticated"], false);
});

test("the relay exports three binary OTLP signals and bounds retries and quotas", async () => {
  const previous = { ...process.env };
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://127.0.0.1:4318/";
  process.env.OTEL_EXPORTER_OTLP_HEADERS = "Authorization=Basic%20example";
  const sent = mock.method(globalThis, "fetch", async () => new Response(""));
  try {
    const relay = new ObservabilityService();
    await relay.receive([span], "user");
    assert.deepEqual(
      sent.mock.calls.map((c) => c.arguments[0]).sort(),
      ["logs", "metrics", "traces"].map(
        (name) => "http://127.0.0.1:4318/v1/" + name,
      ),
    );
    for (const call of sent.mock.calls) {
      const init = call.arguments[1] as RequestInit;
      const headers = new Headers(init.headers);
      assert.equal(headers.get("authorization"), "Basic example");
      assert.equal(headers.get("content-type"), "application/x-protobuf");
      assert.ok(init.body instanceof Uint8Array && init.body.length > 0);
      assert.equal(init.redirect, "error");
    }
    sent.mock.mockImplementation(async () => new Response("", { status: 403 }));
    await assert.rejects(
      relay.receive([span], "user"),
      (error: unknown) =>
        error instanceof HttpException && error.getStatus() === 503,
    );
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    for (let i = 0; i < 20; i++)
      await relay.receive([span], "anonymous:local", 20);
    await assert.rejects(
      relay.receive([span], "anonymous:local", 20),
      (error: unknown) =>
        error instanceof HttpException && error.getStatus() === 429,
    );
  } finally {
    process.env = previous;
    mock.restoreAll();
  }
});
