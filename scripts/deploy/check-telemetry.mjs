import { randomBytes } from "node:crypto";

// Exercise the Worker's OTLP transport with a real page load and no user data.
const traceId = randomBytes(16).toString("hex");
const spanId = randomBytes(8).toString("hex");
const page = new URL("/auth/login", process.env.WEB_URL);
const relay = new URL("/observability/web-public", process.env.API_URL);
const startTime = Date.now();
const login = await fetch(page, {
  headers: { traceparent: `00-${traceId}-${spanId}-01` },
  redirect: "error",
  signal: AbortSignal.timeout(15000),
});
await login.arrayBuffer();
if (!login.ok) throw new Error(`Login page returned HTTP ${login.status}`);

const record = {
  operation: "auth.load",
  traceId,
  spanId,
  client: false,
  startTime,
  endTime: Date.now(),
  status: login.status,
};
const result = await fetch(relay, {
  method: "POST",
  headers: { Origin: page.origin, "Content-Type": "application/json" },
  body: JSON.stringify([record]),
  redirect: "error",
  signal: AbortSignal.timeout(15000),
});
if (result.status !== 204)
  throw new Error(`Telemetry relay returned HTTP ${result.status}`);
