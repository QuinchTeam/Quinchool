import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
  Headers,
} from "@nestjs/common";
import { env } from "../../core/config/env";
import { Quota } from "../../core/http/rate-limit.guard";
import { Public } from "../../core/auth/session.guard";
import {
  type WebError,
  type WebTelemetry,
  webErrorSchema,
  webTelemetrySchema,
} from "./observability.contract";
import { ObservabilityService } from "./observability.service";

@Controller("observability")
export class ObservabilityController {
  constructor(private readonly service: ObservabilityService) {}

  @Post("web-errors")
  @Quota("TELEMETRY_LIMIT")
  @HttpCode(204)
  report(@Body({ schema: webErrorSchema }) failure: WebError) {
    this.service.report(failure);
  }

  @Post("web")
  @Quota("TELEMETRY_LIMIT")
  @HttpCode(204)
  async receive(@Body({ schema: webTelemetrySchema }) records: WebTelemetry) {
    await this.service.receive(records, true);
  }

  @Post("web-public")
  @Public()
  @Quota("PUBLIC_TELEMETRY_LIMIT")
  @HttpCode(204)
  async receivePublic(
    @Body({ schema: webTelemetrySchema }) records: WebTelemetry,
    @Headers("origin") origin: string | undefined,
  ) {
    if (origin !== env.WEB_ORIGIN)
      throw new ForbiddenException({
        code: "ORIGIN_NOT_ALLOWED",
        message: "Origin not allowed",
      });
    // Anonymous telemetry is untrusted even when its origin is allowed.
    await this.service.receive(records, false);
  }
}
