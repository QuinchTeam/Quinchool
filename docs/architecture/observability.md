# Observability

The Worker configuration enables logs and sampled platform traces. Use the
Worker name, deployment version, request outcome and scan ID to investigate
a failure. The API emits structured domain logs. Inspect the queue backlog
and delivery errors separately from the HTTP request that accepted a scan.

Modal captures the AI server's console output. Correlate a scan using its
`scanId` and the `X-Jobs-Scan-Id` response header. Check readiness failures
separately from model quota errors. The CLI runner reports connection and
extraction failures locally. Never include pairing codes, credentials,
prompts or raw listing text in diagnostics.

## Web errors and traces

Production Web uses Sentry for exceptions and error-triggered session replays.
The browser forwards compact error summaries and trace records to the API.
Logs include trace, span and Sentry event IDs where available. With no OTLP
endpoint the API prints summaries and discards relayed browser spans.
Platform traces cover Worker requests separately. The Worker build uses
the public Sentry DSN and skips the Next-specific source map upload. Verify
error reporting, trace coverage and alert delivery during cutover.

## AI observations

Langfuse is optional and independent of infrastructure tracing. Its model
observations can contain prompts and generated text. Restrict access and
configure retention accordingly. See [AI settings](../../apps/ai/README.md).

## Local development

`pnpm infra` starts the [OpenTelemetry Collector](../../infra/otel-collector/config.local.yaml).
Set `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` before starting
`pnpm dev` to send local API, AI and Web server signals to the collector.
Browser telemetry relays through the API. Inspect output with
`docker compose logs -f otel-collector`. Local Sentry transport does not
send errors or replays to the hosted project. Keep reset links and any
local diagnostics private.

The collector accepts OTLP/HTTP logs, traces and metrics. Application
exporters filter payloads and exception details. Check the original Sentry
event for a Web stack trace. Review request failure rates, latency, scan
timeouts, database connections, AI memory and spend before switching
[production traffic](deployment.md).
