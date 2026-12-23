import {
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { WebTelemetry } from "./observability.contract";

import { Batch } from "@quinchool/observability/server";

@Injectable()
export class ObservabilityService {
  // shortcut: quotas are per instance; use shared limits if abuse spans replicas.
  private readonly windows = new Map<
    string,
    { count: number; until: number }
  >();

  async receive(records: WebTelemetry, userId: string, limit = 120) {
    const now = Date.now();
    for (const [id, window] of this.windows) {
      if (window.until <= now) this.windows.delete(id);
    }
    const window = this.windows.get(userId) ?? {
      count: 0,
      until: now + 60_000,
    };
    if (
      window.count >= limit ||
      (this.windows.size >= 1000 && !this.windows.has(userId))
    ) {
      throw new HttpException(
        { code: "TELEMETRY_RATE_LIMITED", message: "Telemetry rate limit" },
        429,
      );
    }
    window.count++;
    this.windows.set(userId, window);

    if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
    try {
      const batch = new Batch("browser");
      const authenticated = !userId.startsWith("anonymous:");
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
