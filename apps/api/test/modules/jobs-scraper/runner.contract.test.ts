import * as assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { boardSearchStats } from "../../../src/modules/jobs-scraper/jobs-scraper.contract";
import {
  discovery,
  preparedListings,
  preparedTask,
  progress,
  submission,
} from "../../../src/modules/jobs-scraper/runner.contract";

test("a browser export needs a page URL, an offset-aware capture, and bounded diagnostics", () => {
  const snapshot = {
    pageUrl: "https://ph.jobstreet.com/job/101",
    capturedAt: "2026-12-26T08:00:00+08:00",
    html: "<time>30m ago</time>",
  };
  const alertStats = {
    inputCount: 2,
    snapshotCount: 1,
    invalidSnapshotCount: 0,
    staleFileCount: 0,
    overLimitCount: 0,
    oversizeCount: 0,
    failedCount: 0,
  };
  const input = {
    lease: randomUUID(),
    listings: null,
    alertHtml: [snapshot, "<article>Listing</article>"],
    alertStats: { ...alertStats, filename: "private.html" },
  };
  assert.deepEqual(discovery.parse(input).alertStats, alertStats);
  for (const invalid of [
    { alertHtml: [{ ...snapshot, capturedAt: "2026-12-26" }] },
    { alertHtml: [{ ...snapshot, pageUrl: "http://example.org" }] },
    { alertHtml: [{ ...snapshot, html: "x".repeat(180001) }] },
    { alertHtml: Array(6).fill(snapshot) },
    { alertStats: { ...alertStats, failedCount: -1 } },
    { alertStats: { ...alertStats, snapshotCount: 6 } },
  ])
    assert.equal(discovery.safeParse({ ...input, ...invalid }).success, false);
});

test("discovery accepts full descriptions within the listing limit", () => {
  const lease = randomUUID();
  for (const length of [4001, 30_000, 30_001]) {
    const listings = [
      { url: "https://ph.jobstreet.com/job/123", content: "x".repeat(length) },
    ];
    assert.equal(
      discovery.safeParse({ lease, listings }).success,
      length <= 30_000,
    );
  }
});

test("only hand off as many listings as the runner can process and submit", () => {
  const lease = randomUUID();
  const listing = {
    source: "LinkedIn",
    url: "https://www.linkedin.com/jobs/view/123",
    content: "Developer",
  };
  for (const count of [40, 41, 90]) {
    const prepared = preparedListings.parse({
      documents: Array.from({ length: count }, () => listing),
      sourceIssues: [],
    });
    const evidence = Array.from({ length: count }, () => ({}));
    assert.equal(preparedTask.safeParse(prepared).success, count <= 40);
    assert.equal(
      progress.safeParse({ lease, completed: count }).success,
      count <= 40,
    );
    assert.equal(
      submission.safeParse({ lease, evidence }).success,
      count <= 40,
    );
  }
});

test("legacy board stats default optional attempts to an empty list", () => {
  const stats = boardSearchStats.parse({
    source: "LinkedIn",
    searches: 1,
    returned: 0,
    accepted: 0,
    failed: false,
  });

  assert.deepEqual(stats.attempts, []);
});

test("search attempt counts and attempt list stay within telemetry bounds", () => {
  const attempt = {
    provider: "codex",
    phase: "initial",
    outcome: "success",
    durationMs: 100,
    targetCount: 8,
    searches: 6,
    returned: 30,
    accepted: 30,
    duplicateCount: 0,
    skippedCount: 0,
  };
  const board = {
    source: "LinkedIn",
    searches: 6,
    returned: 30,
    accepted: 30,
    failed: false,
    attempts: Array.from({ length: 11 }, () => attempt),
  };

  assert.equal(boardSearchStats.safeParse(board).success, true);
  assert.equal(
    boardSearchStats.safeParse({
      ...board,
      attempts: [...board.attempts, attempt],
    }).success,
    false,
  );
  for (const [key, value] of [
    ["provider", "unknown"],
    ["phase", "crawl"],
    ["outcome", "completed"],
    ["targetCount", 9],
    ["accepted", 31],
    ["searches", -1],
    ["returned", -1],
    ["duplicateCount", -1],
    ["postingLabelCount", 91],
    ["updatedDateCount", 91],
    ["invalidDateCount", -1],
    ["skippedCount", -1],
    ["durationMs", -1],
    ["durationMs", Number.MAX_SAFE_INTEGER + 1],
  ] as const) {
    assert.equal(
      boardSearchStats.safeParse({
        ...board,
        attempts: [{ ...attempt, [key]: value }],
      }).success,
      false,
    );
  }
});

test("the API owns trace context on runner tasks", () => {
  const traceparent = "00-11111111111111111111111111111111-2222222222222222-01";
  const input = preparedListings.parse({
    documents: [],
    sourceIssues: [],
    traceparent,
  });
  assert.ok(!("traceparent" in input));
  assert.equal(
    preparedTask.parse({ ...input, traceparent }).traceparent,
    traceparent,
  );
  assert.equal(
    preparedTask.safeParse({ kind: "web-search", traceparent: "invalid" })
      .success,
    false,
  );
});
