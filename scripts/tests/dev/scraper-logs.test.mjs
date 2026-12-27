import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(
  new URL("../../dev/scraper-logs.mjs", import.meta.url),
);

test("local scraper logs follow one scan and only show safe fields", () => {
  const scanId = "a0a0c001-1234-4567-8900-123456789abc";
  const traceId = "a".repeat(32);
  const record = `LogRecord #0
ObservedTimestamp: 2026-12-26 12:00:01.000 +0000 UTC
Timestamp: 1970-01-01 00:00:00 +0000 UTC
Body: Str(extraction.coverage)
Attributes:
     -> app.domain: Str(jobs-scraper)
     -> scanId: Str(${scanId})
     -> source: Str(JobStreet)
     -> missingDateCount: Int(4)
     -> searchOutcome: Str(private)
     -> url: Str(https://example.com)
     -> prompt: Str(private)
Trace ID: ${traceId}
Span ID: 1234567890abcdef
`;
  const input = [
    record.replace("jobs-scraper", "chatbot"),
    record.replace("a0a0c001", "bbbbbbbb"),
    record,
  ].join("");
  const output = execFileSync(process.execPath, [script, "a0a0"], {
    input,
    encoding: "utf8",
  });
  assert.deepEqual(JSON.parse(output), {
    time: "2026-12-26T12:00:01Z",
    event: "extraction.coverage",
    domain: "jobs-scraper",
    scanId,
    traceId,
    source: "JobStreet",
    missingDateCount: 4,
  });
});
