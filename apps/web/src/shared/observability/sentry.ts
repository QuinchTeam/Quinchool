import { contract } from "@quinchool/observability";
import {
  makeFetchTransport,
  type BrowserOptions,
  type Event,
} from "@sentry/browser";
import { apiUrl, withCredentials } from "../clients/http";

export const browserTransport: NonNullable<BrowserOptions["transport"]> = (
  options,
) => {
  const direct = makeFetchTransport(options);
  return {
    ...direct,
    async send(envelope) {
      try {
        return await direct.send(envelope);
      } catch (error) {
        const event = envelope[1].find(
          ([item]) => item.type === "event",
        )?.[1] as Event | undefined;
        const trace = event?.contexts?.trace;
        const type = event?.exception?.values?.[0]?.type;
        if (
          !type ||
          !trace ||
          event?.tags?.service !== contract.services.browser
        )
          throw error;
        const response = await fetch(apiUrl("/observability/web-errors"), {
          ...withCredentials,
          method: "POST",
          redirect: "error",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId: event.event_id,
            operation: event.tags.operation,
            traceId: trace.trace_id,
            spanId: trace.span_id,
            type: contract.browserErrorTypes.includes(type) ? type : "Error",
            status: event.tags["http.status_code"],
          }),
        });
        return { statusCode: response.status };
      }
    },
  };
};
