import assert from "node:assert/strict";
import { captureException, init } from "@sentry/browser";
import { errorContext, safeError } from "@quinchool/observability";
import { test, vi } from "vite-plus/test";

import { browserTransport } from "@/shared/observability/sentry";

test("a blocked Sentry request falls back once with only validated error metadata", async () => {
  const send = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValue(new Response(null, { status: 204 }));
  const client = init({
    dsn: "https://abc@ingest.invalid/1",
    defaultIntegrations: false,
    sendClientReports: false,
    transport: browserTransport,
  });
  try {
    const traceId = "1".repeat(32);
    const spanId = "2".repeat(16);
    const operation = "jobs-scraper.render";
    const submit = () =>
      captureException(
        safeError(operation, new TypeError("private content")),
        errorContext("browser", operation, { traceId, spanId, traceFlags: 1 }),
      );
    const eventId = submit();
    await client?.flush(2000);
    assert.equal(send.mock.calls.length, 2);
    const [url, init] = send.mock.calls[1];
    assert.equal(url, "http://localhost:3001/observability/web-errors");
    assert.equal(init?.credentials, "include");
    assert.ok(typeof init?.body === "string");
    assert.deepEqual(JSON.parse(init.body), {
      operation,
      traceId,
      spanId,
      eventId,
      type: "TypeError",
    });
    submit();
    await client?.flush(2000);
    assert.equal(send.mock.calls.length, 3);
  } finally {
    await client?.close();
    vi.restoreAllMocks();
  }
});
