import { createInterface } from "node:readline";
import contract from "../../packages/observability/contract.json" with { type: "json" };

const prefix = process.argv[2] ?? "";
const counts = new Set([...contract.domainCounts, "status"]);
let record;

// The local debug exporter interleaves detailed logs, spans and metrics.
for await (const line of createInterface({ input: process.stdin })) {
  if (line.startsWith("LogRecord #")) record = {};
  if (!record) continue;
  const body = line.match(/^Body: Str\(([a-z][a-z0-9.-]+)\)$/);
  if (body) record.event = body[1];
  const time = line.match(
    /^(?:Observed)?Timestamp: (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/,
  );
  if (time && !time[1].startsWith("1970-"))
    record.time = time[1].replace(" ", "T") + "Z";
  const trace = line.match(/^Trace ID: ([a-f0-9]{32})$/);
  if (trace) record.traceId = trace[1];
  const field = line.match(/^\s+-> ([\w.]+): \w+\(([^)]*)\)$/);
  if (field) {
    const [, key, value] = field;
    if (key === "app.domain") record.domain = value;
    if (key === "scanId" && /^[a-f0-9-]{36}$/i.test(value))
      record.scanId = value;
    if (counts.has(key) && /^\d+(\.\d+)?$/.test(value))
      record[key] = Math.round(Number(value));
    if (
      Object.hasOwn(contract.domainOptions, key) &&
      contract.domainOptions[key].includes(value)
    )
      record[key] = value;
    if (key === "operation" && /^jobs-scraper\.[a-z.-]+$/.test(value))
      record.operation = value;
  }
  if (!line.startsWith("Span ID:")) continue;
  if (
    record.domain === "jobs-scraper" &&
    record.scanId?.startsWith(prefix) &&
    record.event &&
    (record.event !== "request.completed" ||
      record.operation === "jobs-scraper.consume")
  )
    console.log(JSON.stringify(record));
  record = undefined;
}
