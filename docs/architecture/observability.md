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
- The browser reports network failures and non-JSON gateway errors. The API reports its own JSON errors. If the browser cannot reach Sentry, it sends only the event and trace identifiers, operation, error type and optional gateway status to the authenticated `POST /observability/web-errors` endpoint. Relayed events carry `delivery=api`. Sentry rate limits and rejected events do not trigger a retry.

## Following a job scan

Search Loki for the scan UUID. Open the trace from the API request or queue delivery.
The API records Nest route templates, queue sends, claims, runner handoffs, grading
and persistence. The runner echoes the supplied `traceparent` only on lease requests.
Claims link to the originating trace. Older runners still correlate by scan ID.

The first request that marks a scan expired reports `SearchLeaseExpiredError` or `ScanDeadlineError`, even when the status read returns HTTP 200. If a runner reports 503s and Sentry is empty, compare the lease and discovery requests with Cloudflare's `exceededResources` counts for `quinchool-api`. A Worker can stop before it sends telemetry.

In Sentry, `AiReadinessError` means the health check failed before submission.
`AiStreamInterruptedError` means the stream ended before the API received a
complete result or error and no usable checkpoint was available. Compare
the event time with Modal server shutdown logs even if the scan request
shows HTTP 200. When comparing job counts, separate the
`jobs-scraper.checkpoint` span from final grading.

After [local setup](#local-development), run `pnpm logs:scraper` in another terminal. It reads the collector's last 15 minutes and follows new records. Pass a scan UUID or prefix, for example `pnpm logs:scraper a0a0c001`, to follow one scan. Each JSON line includes the scan ID and the emitting trace ID when available. Compare event times across services because exports can arrive out of order.

| Event                                          | What to check                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `jobs-scraper.discovery.attempt`               | The runner prints this locally as each agent finishes. The API records the attempts when the runner submits a board batch. Compare provider, phase, duration and outcome. A timeout can include completed web searches without a usable final answer.                                                                                |
| `jobs-scraper.discovery.board`                 | Compare returned rows with accepted distinct leads and matched detail responses. A lead still needs verification.                                                                                                                                                                                                                    |
| `results.completed`                            | Compare public search pages read (`pageCount`), cards parsed (`cardCount`) and distinct board IDs (`listingCount`). `outsideWindowCount` counts old coding roles. `acceptedCount` includes matching cards that verify or contradict an agent lead.                                                                                   |
| `pages.completed`                              | For each board, compare `targetCount` with HTML responses (`pageCount`), usable details (`acceptedCount`) and jobs that kept only prior evidence (`fallbackCount`). Check `disallowedCount`, `blockedCount`, `timeoutCount`, `failedCount` and `emptyPageCount` for gaps. A rate limit can halt the board after one blocked request. |
| `jobs-scraper.alerts.read`                     | Compare accepted exports with malformed snapshots, oversized files, stale files and read failures. This event also appears in runner output.                                                                                                                                                                                         |
| `alert.parsed` and `alerts.completed`          | Check each one-based `exportIndex` and the totals. Date signals distinguish JSON-LD, embedded job data, microdata, board markup and visible labels. Repeated markup can provide multiple signals for one job.                                                                                                                        |
| `discovery.filtered`                           | Check duplicate IDs, invalid links and over-limit rows.                                                                                                                                                                                                                                                                              |
| `date.evidence`                                | Find a one-based `documentIndex` within a scan. Check `dateKind`, `dateFormat`, `dateOutcome`, `oldestAgeMinutes` and `daysOutsideWindow`. A confirmed date can still have `unknownLocationCount` equal to one.                                                                                                                      |
| `extraction.coverage` and `extraction.partial` | Compare missing fields, unread detail pages (`missingDetailCount`) and empty skills with the candidate count for that board. Check failed extractions and rule fallbacks.                                                                                                                                                            |
| `classification.skipped` and `scan.completed`  | Check missing titles, foreign locations and dates outside the seven-day window. Unverified ages and missing dates stay with the lead.                                                                                                                                                                                                |
| `scan.checkpoint`                              | FastAPI graded a snapshot during a long automatic scan. A normal completion saves the final result instead.                                                                                                                                                                                                                          |
| `jobs-scraper.stream.recovered`                | The API saved the snapshot after a disconnect. Check the affected boards in **Scan notes**.                                                                                                                                                                                                                                          |
| `jobs-scraper.persistence.completed`           | `acceptedCount` counts successful writes including updates. `missingDateCount` counts saved leads without a usable board date. `recoveredDateCount` counts prior leads that gained an original posting date, including those that aged out.                                                                                          |

The discovery phases are `initial`, `broaden`, `details` and `dates`. Within one attempt, `accepted` counts newly seen IDs. Compare `targetCount`, `offTargetIdCount`, `postedDateCount`, `createdDateCount`, `updatedDateCount`, `anchoredAgeCount`, `unanchoredAgeCount`, `invalidDateCount` and `noRecognizableDateCount`. `postingLabelCount` is the legacy alias for `postedDateCount`. One listing can have several labels or appear in several attempts. Use `extraction.coverage` for candidate counts after merging.

When a scan saves zero jobs, find the last stage with usable evidence. A `timeout` means the CLI exceeded its time budget. A `deadline` means too little scan time remained to start another lookup. FastAPI verifies the Manila date after discovery. For a `no-snapshot` age, try a [saved browser page](../features/jobs-scraper.md#optional-html-exports) for the same job. A `crosses-midnight` age needs a more precise date. Check source markup for `invalid`, `unlabeled` or `conflict` outcomes. The shared `domainCounts` and `domainOptions` allow numeric diagnostics and fixed labels only. The viewer leaves out URLs, titles, filenames, credentials, snippets and raw HTML.

## Production

1. In the Grafana Cloud Portal, select the stack, open **OpenTelemetry** and choose **Configure**. Generate a stack-scoped write token with `logs:write`, `traces:write` and `metrics:write`. See [Grafana's OTLP instructions](https://grafana.com/docs/grafana-cloud/send-data/otlp/send-data-otlp/).
2. Save `OTEL_EXPORTER_OTLP_ENDPOINT` (the HTTPS gateway ending in `/otlp`) and `OTEL_EXPORTER_OTLP_HEADERS` (the complete `Authorization=Basic%20…` value) as GitHub Actions secrets. Do not include shell quotes. Keep both out of client bundles. Configure `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` as repository variables.
3. [Deployment](../../.github/workflows/deploy.yml) checks the gateway using empty binary OTLP requests before changing production. It binds credentials only to the running Workers and the private Modal server. Workers flush through `waitUntil`. Modal batches exports and flushes at shutdown. No always-on collector is required.
4. Trigger a normal signed-in operation. In Grafana Explore, query Loki with `{service_name="quinchool-api"}` and open the corresponding trace ID in Tempo. Check the browser, API and AI spans for a generation request. In Metrics, look for `quinchool_requests_total` and `quinchool_request_duration_seconds_bucket`. For a failure, match Sentry's trace ID or the log's event ID. Check the queue consumer separately from the HTTP 202 that queued a scan.

The Grafana Cloud login for interactive queries is separate from production ingestion. Correlation uses shared IDs. No Grafana access to Sentry's API is required.

## Local development

Run `pnpm install` to prepare the shared package. After changing its TypeScript or contract, run `pnpm --filter @quinchool/observability build`. Start `pnpm infra` and set `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` before `pnpm dev`. The [local collector](../../infra/otel-collector/config.local.yaml) prints OTLP logs, traces and metrics to `docker compose logs -f otel-collector`. Leave production credentials unset. With no endpoint, exports are disabled and application payloads never fall back to stdout.

Local password resets write the latest link to the ignored `apps/api/.dev-reset-link` file. Treat it as a credential and delete it after use. Production has no development mailbox.
