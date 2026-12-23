"""Check all three Grafana write scopes before releasing any runtime."""

import http.client
import os
import re
from urllib.parse import unquote, urlsplit

endpoint = urlsplit(os.environ["OTEL_EXPORTER_OTLP_ENDPOINT"].strip())
header = unquote(os.environ["OTEL_EXPORTER_OTLP_HEADERS"].strip())
if not (
    endpoint.scheme == "https"
    and re.fullmatch(r"otlp-gateway-[a-z0-9-]+\.grafana\.net", endpoint.netloc)
    and endpoint.path.rstrip("/") == "/otlp"
    and re.fullmatch(r"authorization=Basic [A-Za-z0-9+/]+=*", header, re.IGNORECASE)
    and os.environ["SENTRY_DSN"]
):
    raise SystemExit(
        "Configure the Grafana Cloud OTLP endpoint, authorization header and Sentry DSN."
    )

# An empty protobuf export request contains no application data. Never follow redirects.
for signal in ("logs", "traces", "metrics"):
    conn = http.client.HTTPSConnection(endpoint.netloc, timeout=10)
    try:
        conn.request(
            "POST",
            f"/otlp/v1/{signal}",
            body=b"",
            headers={
                "Authorization": header.split("=", 1)[1],
                "Content-Type": "application/x-protobuf",
            },
        )
        response = conn.getresponse()
        if not 200 <= response.status < 300:
            raise SystemExit(
                f"Grafana rejected {signal} export (HTTP {response.status})."
            )
    finally:
        conn.close()
