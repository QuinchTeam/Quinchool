import { SpanKind } from "@opentelemetry/api";
import * as assert from "node:assert/strict";
import { mock, test } from "node:test";
import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import {
  Batch,
  boundary,
  domainLog,
  observeDomain,
  observeRequest,
  recordFailure,
  recordScan,
  recordRoute,
  traceparent,
} from "@quinchool/observability/server";
import { requestTelemetry } from "../../../src/core/observability/request";

const parent = `00-${"1".repeat(32)}-${"2".repeat(16)}-01`;

test("request end and close emit one outcome, without path or payload", () => {
  const logs = mock.method(Batch.prototype, "log", () => {});
  try {
    for (const status of [200, 422, 499, 503]) {
      const response = Object.assign(new EventEmitter(), {
        statusCode: status,
        writableFinished: status !== 499,
      });
      requestTelemetry(
        {
          path: "/finance-tracker/private",
          method: "POST",
          headers: { traceparent: parent },
        } as unknown as Request,
        response as unknown as Response,
        () => {
          assert.ok(traceparent()?.startsWith(parent.slice(0, 36)));
        },
      );
      response.emit(status === 499 ? "close" : "finish");
      response.emit("close");
      const fields = logs.mock.calls.at(-1)!.arguments[2];
      assert.ok(fields);
      assert.equal(fields.operation, "finance-tracker.post");
      assert.equal(fields.status, status);
    }
    assert.equal(logs.mock.callCount(), 4);
    assert.ok(
      !JSON.stringify(logs.mock.calls.map((c) => c.arguments)).includes(
        "private",
      ),
    );
    requestTelemetry(
      { path: "/observability/web" } as Request,
      {} as Response,
      () => {},
    );
    assert.equal(logs.mock.callCount(), 4);
  } finally {
    mock.restoreAll();
  }
});

test("queue failures link one sanitized Sentry exception to the active OTel trace", async () => {
  const capture = mock.fn((_error: Error, _context: unknown) => "3".repeat(32));
  const batches: Batch[] = [];
  mock.method(Batch.prototype, "flush", async function (this: Batch) {
    batches.push(this);
  });
  try {
    await observeRequest(
      {
        name: "jobs-scraper.consume",
        queue: true,
        service: "api",
        parent,
        capture,
      },
      async () => {
        const root = traceparent();
        await observeDomain("ai.request", async () => {
          assert.notEqual(traceparent(), root);
          assert.ok(traceparent()?.startsWith(parent.slice(0, 36)));
        });
        recordFailure(new Error("private prompt"), 503);
      },
    );
    assert.equal(traceparent(), undefined);
    assert.equal(capture.mock.callCount(), 1);
    assert.equal(
      capture.mock.calls[0].arguments[0].message,
      "jobs-scraper.consume failed",
    );
    const [child, root] = batches[0].spans;
    assert.equal(root.spanContext().traceId, "1".repeat(32));
    assert.equal(child.parentSpanContext?.spanId, root.spanContext().spanId);
    assert.equal(root.attributes["sentry.event_id"], "3".repeat(32));
    assert.deepEqual(capture.mock.calls[0].arguments[1], {
      tags: {
        service: "quinchool-api",
        operation: "jobs-scraper.consume",
        "app.domain": "jobs-scraper",
      },
      contexts: {
        trace: {
          trace_id: root.spanContext().traceId,
          span_id: root.spanContext().spanId,
        },
      },
    });
    boundary({ name: "auth.get", service: "api", capture }, (end) => end(401));
    assert.equal(capture.mock.callCount(), 1);
  } finally {
    mock.restoreAll();
  }
});

test("a queue carries only the scan ID and trace parent across requests", async (t) => {
  const batches: Batch[] = [];
  t.mock.method(Batch.prototype, "flush", async function (this: Batch) {
    batches.push(this);
  });
  const logs = t.mock.method(Batch.prototype, "log", () => {});
  const scanId = "12345678-1111-4222-8333-123456789abc";
  const queued = await observeRequest(
    { name: "jobs-scraper.post", service: "api", parent },
    async () => {
      recordRoute("POST", "/jobs-scraper/scans");
      recordScan(scanId);
      return observeDomain("jobs-scraper.enqueue", async () => traceparent());
    },
  );
  await observeRequest(
    {
      name: "jobs-scraper.consume",
      service: "api",
      queue: true,
      scanId,
      parent: queued,
    },
    async () => {
      await observeDomain(
        "ai.request",
        async () => {
          domainLog("info", "jobs-scraper.discovery.board", {
            domain: "jobs-scraper",
            source: "JobStreet",
            accepted: 2,
            content: "private",
            userId: 123,
          });
        },
        {
          operation: "jobs-scraper.scan",
          mode: "rule-based",
          prompt: "private",
          secret: 1,
        },
      );
    },
  );
  const [producer, http] = batches[0].spans;
  const [client, consumer] = batches[1].spans;
  assert.equal(http.attributes["http.route"], "/jobs-scraper/scans");
  assert.equal(producer.kind, SpanKind.PRODUCER);
  assert.equal(consumer.kind, SpanKind.CONSUMER);
  assert.equal(client.kind, SpanKind.CLIENT);
  assert.equal(
    consumer.parentSpanContext?.spanId,
    producer.spanContext().spanId,
  );
  assert.equal(client.attributes.operation, "jobs-scraper.scan");
  for (const span of [http, producer, consumer, client]) {
    assert.equal(span.attributes.scanId, scanId);
    assert.equal(span.spanContext().traceId, "1".repeat(32));
    assert.doesNotMatch(
      JSON.stringify(span.attributes),
      /private|secret|userId/,
    );
  }
  assert.equal(logs.mock.callCount(), 3);
  assert.deepEqual(logs.mock.calls[1].arguments[2], {
    "app.domain": "jobs-scraper",
    source: "JobStreet",
    accepted: 2,
    scanId,
  });
});

test("a runner claim links the originating scan without accepting malformed identifiers", async (t) => {
  const batches: Batch[] = [];
  t.mock.method(Batch.prototype, "flush", async function (this: Batch) {
    batches.push(this);
  });
  await observeRequest(
    { name: "jobs-scraper.post", service: "api" },
    async () => {
      recordScan("12345678-1111-4222-8333-123456789abc", parent);
      recordScan("private");
      recordFailure(new Error("private"), 499);
    },
  );
  const [claim] = batches[0].spans;
  assert.equal(claim.links[0].context.traceId, "1".repeat(32));
  assert.equal(claim.attributes["http.response.status_code"], 499);
  assert.equal(claim.attributes.scanId, "12345678-1111-4222-8333-123456789abc");
  assert.equal(claim.events.length, 0);
});
