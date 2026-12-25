import {
  type BrowserSpan,
  browserRecord,
  createTracer,
} from "@quinchool/observability";
import { apiUrl, withCredentials } from "../clients/http";

const pending: BrowserSpan[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

// Do not instrument this fetch. A failed export must never trigger another export.
export function flushTelemetry() {
  clearTimeout(timer);
  timer = undefined;
  if (!pending.length) return;
  const init = {
    ...withCredentials,
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pending.splice(0)),
  };
  void fetch(apiUrl("/observability/web"), init)
    .then((response) =>
      response.status === 401
        ? fetch(apiUrl("/observability/web-public"), init)
        : undefined,
    )
    .catch(() => {});
}

export const tracer = createTracer("browser", (span) => {
  if (typeof window === "undefined") return;
  pending.push(browserRecord(span));
  if (pending.length === 50) flushTelemetry();
  else timer ??= setTimeout(flushTelemetry, 500);
});
