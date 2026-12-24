import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { observeOperation } from "../../../../src/lib/observability/operation.ts";
import { flushTelemetry } from "../../../../src/lib/observability/telemetry.ts";

test("a browser batch keeps parent IDs, retries once anonymously and never exports payloads", async () => {
  vi.stubGlobal("window", {});
  const sent = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("", { status: 401 }));
  try {
    await observeOperation("dashboard.load", () =>
      observeOperation("chatbot.get", async () => "private payload"),
    );
    flushTelemetry();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(sent.mock.calls.length, 2);
    assert.equal(
      sent.mock.calls[1][0],
      "http://localhost:3001/observability/web-public",
    );
    const body = sent.mock.calls[0][1]?.body;
    assert.ok(typeof body === "string");
    assert.equal(body.includes("private"), false);
    const [child, parent] = JSON.parse(body);
    assert.equal(child.traceId, parent.traceId);
    assert.equal(child.parentSpanId, parent.spanId);
    assert.equal(parent.status, 200);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
