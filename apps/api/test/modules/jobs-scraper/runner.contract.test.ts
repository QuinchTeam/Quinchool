import * as assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  preparedListings,
  preparedTask,
  progress,
  submission,
} from "../../../src/modules/jobs-scraper/runner.contract";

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
