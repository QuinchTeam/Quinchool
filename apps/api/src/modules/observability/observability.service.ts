import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { WebError, WebTelemetry } from "./observability.contract";

import { Batch } from "@quinchool/observability/server";

let capture: ((failure: WebError) => void) | undefined;

export function bindBrowserErrors(reporter: (failure: WebError) => void) {
  capture = reporter;
}

@Injectable()
export class ObservabilityService {
  report(failure: WebError) {
    capture?.(failure);
  }

  async receive(records: WebTelemetry, authenticated: boolean) {
    if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
    try {
      const batch = new Batch("browser");
      for (const record of records) batch.browser(record, authenticated);
      await batch.flush();
    } catch {
      throw new ServiceUnavailableException({
        code: "TELEMETRY_UNAVAILABLE",
        message: "Telemetry unavailable",
      });
    }
  }
}
