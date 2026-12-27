import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { Quota } from "../../core/http/rate-limit.guard";
import type { z } from "zod";
import { env } from "../../core/config/env";
import { Public, UserId } from "../../core/auth/session.guard";
import { scanIdSchema } from "./jobs-scraper.contract";
import {
  approval,
  pairing,
  poll,
  progress,
  discovery,
  submission,
  runnerIdSchema,
  type RunnerDevice,
} from "./runner.contract";
import { Device, RunnerAuth } from "./runner.guard";
import { RunnerService } from "./runner.service";

@Controller("jobs-scraper/runners")
export class RunnerController {
  constructor(private readonly runners: RunnerService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@UserId() userId: string) {
    return this.runners.list(userId);
  }

  @Header("Cache-Control", "no-store")
  @Post("pairings")
  @Quota("AUTH_LIMIT")
  @HttpCode(204)
  pairing(
    @UserId() userId: string,
    @Headers("origin") origin: string,
    @Body({ schema: approval }) input: z.infer<typeof approval>,
  ) {
    if (origin !== env.WEB_ORIGIN)
      throw new ForbiddenException("Approve pairing from Quinchool.");
    return this.runners.pairing(userId, input.challenge);
  }

  @Delete(":id")
  @HttpCode(204)
  revoke(
    @UserId() userId: string,
    @Param("id", { schema: runnerIdSchema }) id: string,
  ) {
    return this.runners.revoke(userId, id);
  }

  @Post()
  @Public()
  @Quota("AUTH_LIMIT")
  @Header("Cache-Control", "no-store")
  pair(@Body({ schema: pairing }) input: z.infer<typeof pairing>) {
    return this.runners.pair(input.verifier, input.name, input.providers);
  }

  @Post("leases")
  @RunnerAuth()
  @HttpCode(200)
  claim(
    @Device() device: RunnerDevice,
    @Body({ schema: poll }) input: z.infer<typeof poll>,
  ) {
    return this.runners.claim(device, input.providers, input.webSearch);
  }

  @Patch("leases/:id")
  @RunnerAuth()
  renew(
    @Device() device: RunnerDevice,
    @Param("id", { schema: scanIdSchema }) id: string,
    @Body({ schema: progress }) input: z.infer<typeof progress>,
  ) {
    return this.runners.renew(device, id, input.lease, input.completed);
  }

  @Post("leases/:id/discovery")
  @RunnerAuth()
  @HttpCode(200)
  discover(
    @Device() device: RunnerDevice,
    @Param("id", { schema: scanIdSchema }) id: string,
    @Body({ schema: discovery }) input: z.infer<typeof discovery>,
  ) {
    return this.runners.discover(
      device,
      id,
      input.lease,
      input.listings,
      input.stats,
      input.alertHtml,
      input.alertStats,
    );
  }

  @Post("leases/:id/results")
  @RunnerAuth()
  submit(
    @Device() device: RunnerDevice,
    @Param("id", { schema: scanIdSchema }) id: string,
    @Body({ schema: submission }) input: z.infer<typeof submission>,
  ) {
    return this.runners.submit(device, id, input.lease, input.evidence);
  }
}
