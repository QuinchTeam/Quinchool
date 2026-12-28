import * as Sentry from "@sentry/cloudflare";
import {
  contract,
  errorContext,
  pageDomain,
  requestName,
} from "./dist/index.js";
import { observeRequest } from "./dist/server.js";

export function captureBrowserError({
  eventId,
  operation,
  traceId,
  spanId,
  type,
  status,
}) {
  if (!Sentry.isEnabled()) return;
  const { tags, contexts } = errorContext("browser", operation, {
    traceId,
    spanId,
  });
  Sentry.captureEvent({
    event_id: eventId,
    level: "error",
    tags: {
      ...tags,
      delivery: "api",
      ...(status && { "http.status_code": status }),
    },
    contexts,
    exception: { values: [{ type, value: operation + " failed" }] },
  });
}

export function instrumentWorker(service, handler) {
  const options = (ctx) => ({
    service,
    waitUntil: (promise) => ctx.waitUntil(promise),
    capture: (error, context) =>
      Sentry.isEnabled() ? Sentry.captureException(error, context) : undefined,
  });
  const worker = {
    fetch(request, env, ctx) {
      const { pathname } = new URL(request.url);
      const run = () => handler.fetch(request, env, ctx);
      if (
        pathname.startsWith("/observability/") ||
        pathname === "/health" ||
        pathname.startsWith("/_next/") ||
        pathname.startsWith("/assets/")
      )
        return run();
      return observeRequest(
        {
          ...options(ctx),
          name:
            service === "api"
              ? requestName(pathname, request.method)
              : `${pageDomain(pathname)}.render`,
          parent: request.headers.get("traceparent") ?? undefined,
        },
        run,
      );
    },
  };
  if (handler.queue) {
    worker.queue = async (batch, env, ctx) => {
      for (const message of batch.messages) {
        await observeRequest(
          {
            ...options(ctx),
            queue: true,
            name: "jobs-scraper.consume",
            parent: message.body.traceparent,
            scanId: message.body.scanId,
          },
          () => handler.queue(message.body, env, ctx),
        );
        message.ack();
      }
    };
  }
  return Sentry.withSentry(
    (env) => ({
      dsn: env.SENTRY_DSN,
      enabled: Boolean(env.SENTRY_DSN),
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
      beforeSend(event) {
        const relayed =
          service === "api" &&
          event.tags?.service === contract.services.browser &&
          event.tags.delivery === "api";
        if (!relayed && event.tags?.service !== contract.services[service])
          return null;
        delete event.request;
        delete event.user;
        delete event.breadcrumbs;
        delete event.extra;
        return event;
      },
    }),
    worker,
  );
}
