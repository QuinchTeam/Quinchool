import {
  ROOT_CONTEXT,
  SeverityNumber,
  SpanKind,
  SpanStatusCode,
  trace,
  type SpanContext,
} from "@opentelemetry/api";
import { hrTimeToMilliseconds, millisToHrTime } from "@opentelemetry/core";
import {
  ProtobufLogsSerializer,
  ProtobufMetricsSerializer,
  ProtobufTraceSerializer,
} from "@opentelemetry/otlp-transformer";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  LoggerProvider,
  type ReadableLogRecord,
} from "@opentelemetry/sdk-logs";
import { MeterProvider, MetricReader } from "@opentelemetry/sdk-metrics";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";
import {
  contract,
  domain,
  outcome,
  type BrowserSpan,
  type Level,
  type Service,
} from "./index.js";

// Workers cannot run a periodic exporter or share in-flight I/O across requests.
class RequestReader extends MetricReader {
  protected async onShutdown() {}
  protected async onForceFlush() {}
}

function instruments(service: Service) {
  const reader = new RequestReader();
  const resource = resourceFromAttributes({
    "service.name": contract.services[service],
    "service.instance.id": crypto.randomUUID(),
  });
  const meter = new MeterProvider({ resource, readers: [reader] }).getMeter(
    contract.scope,
  );
  const { requests, duration, unit, buckets } = contract.metrics;
  return {
    reader,
    count: meter.createCounter(requests),
    duration: meter.createHistogram(duration, {
      unit,
      advice: { explicitBucketBoundaries: buckets },
    }),
  };
}

const meters = new Map<Service, ReturnType<typeof instruments>>();

async function send(signal: string, bytes?: Uint8Array) {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.replace(/\/+$/, "");
  if (!endpoint || !bytes) return;
  const headers = new Headers({ "content-type": "application/x-protobuf" });
  const auth =
    process.env.OTEL_EXPORTER_OTLP_HEADERS?.match(/^authorization=(.+)$/i);
  if (auth) headers.set("authorization", decodeURIComponent(auth[1]));
  const response = await fetch(`${endpoint}/v1/${signal}`, {
    method: "POST",
    redirect: "error",
    headers,
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(3000),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error("OTLP export failed");
}

export class Batch {
  private readonly logs: ReadableLogRecord[] = [];
  readonly spans: ReadableSpan[] = [];
  private readonly logger;
  private readonly resource;

  constructor(private readonly service: Service) {
    this.resource = resourceFromAttributes({
      "service.name": contract.services[service],
    });
    this.logger = new LoggerProvider({
      resource: this.resource,
      processors: [
        {
          onEmit: (record) => {
            if (this.logs.length < 100) this.logs.push(record);
          },
          async shutdown() {},
          async forceFlush() {},
        },
      ],
    }).getLogger(contract.scope);
  }

  log(
    level: Level,
    event: string,
    fields: Record<string, string | number>,
    parent?: SpanContext,
  ) {
    this.logger.emit({
      context: parent
        ? trace.setSpanContext(ROOT_CONTEXT, parent)
        : ROOT_CONTEXT,
      body: event,
      severityText: level.toUpperCase(),
      severityNumber: {
        info: SeverityNumber.INFO,
        warn: SeverityNumber.WARN,
        error: SeverityNumber.ERROR,
      }[level],
      attributes: fields,
    });
  }

  summary(span: ReadableSpan) {
    const feature = domain(span.name.split(".")[0]);
    const status = Number(span.attributes["http.response.status_code"]);
    const durationMs = hrTimeToMilliseconds(span.duration);
    const result = outcome(status);
    const id = span.attributes["sentry.event_id"];
    const scanId = span.attributes.scanId;
    const errorType = span.attributes["error.type"];
    const route = span.attributes["http.route"];
    this.log(
      status >= 500 ? "error" : status >= 400 ? "warn" : "info",
      contract.events[result],
      {
        "app.domain": feature,
        operation: span.name,
        status,
        durationMs,
        ...(typeof scanId === "string" ? { scanId } : {}),
        ...(typeof errorType === "string" ? { errorType } : {}),
        ...(typeof route === "string" ? { route } : {}),
        ...(typeof id === "string" ? { "sentry.event_id": id } : {}),
      },
      span.spanContext(),
    );
    let meter = meters.get(this.service);
    if (!meter) {
      meter = instruments(this.service);
      meters.set(this.service, meter);
    }
    meter.count.add(1, { "app.domain": feature, outcome: result });
    meter.duration.record(durationMs / 1000, { "app.domain": feature });
  }

  // The public relay accepts a bounded projection, never arbitrary OTLP bytes or labels.
  browser(record: BrowserSpan, authenticated: boolean) {
    const {
      traceId,
      spanId,
      parentSpanId,
      operation,
      status,
      startTime,
      endTime,
      eventId,
    } = record;
    const context = { traceId, spanId, traceFlags: 1 };
    const span: ReadableSpan = {
      name: operation,
      kind: record.client ? SpanKind.CLIENT : SpanKind.INTERNAL,
      spanContext: () => context,
      parentSpanContext: parentSpanId
        ? { ...context, spanId: parentSpanId }
        : undefined,
      startTime: millisToHrTime(startTime),
      endTime: millisToHrTime(endTime),
      duration: millisToHrTime(endTime - startTime),
      resource: this.resource,
      instrumentationScope: { name: contract.scope },
      attributes: {
        "app.domain": domain(operation.split(".")[0]),
        "app.telemetry.authenticated": authenticated,
        "validation.error_count": record.validationErrors,
        "flow.partial_failure": record.partialFailure,
        "http.response.status_code": status,
        ...(eventId ? { "sentry.event_id": eventId } : {}),
      },
      status: {
        code: status >= 500 ? SpanStatusCode.ERROR : SpanStatusCode.UNSET,
      },
      events: [],
      links: [],
      ended: true,
      droppedAttributesCount: 0,
      droppedEventsCount: 0,
      droppedLinksCount: 0,
    };
    this.spans.push(span);
    if (!parentSpanId || eventId) this.summary(span);
  }

  async flush() {
    if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
    const meter = meters.get(this.service);
    const metrics = meter && (await meter.reader.collect());
    await Promise.all([
      this.spans.length &&
        send("traces", ProtobufTraceSerializer.serializeRequest(this.spans)),
      this.logs.length &&
        send("logs", ProtobufLogsSerializer.serializeRequest(this.logs)),
      metrics &&
        send(
          "metrics",
          ProtobufMetricsSerializer.serializeRequest(metrics.resourceMetrics),
        ),
    ]);
  }
}
