import { init } from "@sentry/browser";
import {
  captureOperationError,
  pageDomain,
} from "./shared/observability/operation";
import { flushTelemetry } from "./shared/observability/telemetry";

if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PUBLIC_SENTRY_DSN
) {
  init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment: "production",
    defaultIntegrations: false,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
  });
}

window.addEventListener("pagehide", flushTelemetry);
window.addEventListener("error", (event) => {
  if (event.error)
    captureOperationError(
      `${pageDomain(location.pathname)}.render`,
      event.error,
    );
});
window.addEventListener("unhandledrejection", (event) => {
  captureOperationError(
    `${pageDomain(location.pathname)}.request`,
    event.reason,
  );
});
