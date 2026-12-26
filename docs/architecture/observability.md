# Observability

The [shared contract](../../packages/observability/contract.json) defines service names, feature names, outcomes and metric instruments. Web and API use the [TypeScript facade](../../packages/observability/index.ts). FastAPI reads the same file in development and from its production image. Each runtime uses its own OpenTelemetry SDK.

| Signal                     | Production destination                        | Correlation                                                                                              |
| -------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Application logs           | Grafana Cloud Loki                            | Service, domain, operation, trace ID and span ID                                                         |
| Traces and spans           | Grafana Cloud Tempo                           | W3C `traceparent`                                                                                        |
| Request count and duration | Grafana Cloud Metrics (Prometheus compatible) | Service, domain and count by outcome                                                                     |
| Exceptions                 | Sentry                                        | OpenTelemetry trace ID and span ID. The corresponding outcome includes `sentry.event_id` when available. |

## Instrumenting features

- Web uses `apiFetch` for API requests and `observeOperation` for feature work. Client spans are batched and sent to the API through the bounded, validated relay. Only API URLs receive trace headers. Dashboard server requests inherit the Web Worker's context.
- The API Worker owns the HTTP span. Local Nest uses middleware instead. `observeDomain` adds child spans around calls to AI and tool execution. Queue messages carry the trace parent and scan ID. Use `recordFailure` when handling a failure without throwing, including a persisted failed scan.
- AI uses one ASGI request boundary and `@domain_operation` around feature work. Provider spans carry model and token counts. A failed NDJSON stream changes the recorded outcome even after the response starts.
- Emit one terminal log per request, top-level browser operation or queue delivery. Add an explicit domain event only for a distinct operational decision such as provider fallback. Never log prompt text, completions, credentials, HTTP bodies, raw URLs, personal fields or exception messages. Never use user, scan or trace IDs as metric labels.
- Sentry captures sanitized exceptions. Its tracing, logs and session replay are disabled. User-initiated bug reports remain available. There is no separate LLM tracing exporter.

## Following a job scan

Search Loki for the scan UUID. Open the trace from the API request or queue delivery.
The API records Nest route templates, queue sends, claims, runner handoffs, grading
and persistence. The runner echoes the supplied `traceparent` only on lease requests.
Claims link to the originating trace. Older runners still correlate by scan ID.

FastAPI records discovery, duplicate filtering, extraction, provider fallback and
classification. `jobs-scraper.discovery.board` shows returned and accepted results
per board. `classification.skipped` separates missing Philippine locations, update-only
dates and out-of-window postings. `domainCounts` and `domainOptions` in the shared
contract control which scan fields both services can export.

## Production

1. In the Grafana Cloud Portal, select the stack, open **OpenTelemetry** and choose **Configure**. Generate a stack-scoped write token with `logs:write`, `traces:write` and `metrics:write`. See [Grafana's OTLP instructions](https://grafana.com/docs/grafana-cloud/send-data/otlp/send-data-otlp/).
2. Save `OTEL_EXPORTER_OTLP_ENDPOINT` (the HTTPS gateway ending in `/otlp`) and `OTEL_EXPORTER_OTLP_HEADERS` (the complete `Authorization=Basic%20…` value) as GitHub Actions secrets. Do not include shell quotes. Keep both out of client bundles. Configure `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` as repository variables.
3. [Deployment](../../.github/workflows/deploy.yml) checks the gateway using empty binary OTLP requests before changing production. It binds credentials only to the running Workers and the private Modal server. Workers flush through `waitUntil`. Modal batches exports and flushes at shutdown. No always-on collector is required.
4. Trigger a normal signed-in operation. In Grafana Explore, query Loki with `{service_name="quinchool-api"}` and open the corresponding trace ID in Tempo. Check the browser, API and AI spans for a generation request. In Metrics, look for `quinchool_requests_total` and `quinchool_request_duration_seconds_bucket`. For a failure, match Sentry's trace ID or the log's event ID. Check the queue consumer separately from the HTTP 202 that queued a scan.

The Grafana Cloud login for interactive queries is separate from production ingestion. Correlation uses shared IDs. No Grafana access to Sentry's API is required.

## Local development

Run `pnpm install` to prepare the shared package. After changing its TypeScript or contract, run `pnpm --filter @quinchool/observability build`. Start `pnpm infra` and set `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` before `pnpm dev`. The [local collector](../../infra/otel-collector/config.local.yaml) prints OTLP logs, traces and metrics to `docker compose logs -f otel-collector`. Leave production credentials unset. With no endpoint, exports are disabled and application payloads never fall back to stdout.

Local password resets write the latest link to the ignored `apps/api/.dev-reset-link` file. Treat it as a credential and delete it after use. Production has no development mailbox.
