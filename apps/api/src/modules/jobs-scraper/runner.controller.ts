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
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { env } from "../../core/config/env";
import { SessionGuard, UserId } from "../../core/auth/session.guard";
import { ZodValidationPipe } from "../../shared/pipes/zod-validation.pipe";
import { boardSearchStats, runnerProvider } from "./jobs-scraper.contract";
import { RunnerService } from "./runner.service";

const poll = z.object({
  providers: z.array(runnerProvider).min(1).max(3),
  webSearch: z.boolean().default(false),
});
const discovery = z.object({
  alertHtml: z.array(z.string().max(180_000)).max(5).default([]),
  stats: z.array(boardSearchStats).max(3).default([]),
  lease: z.uuid(),
  listings: z
    .array(
      z.object({
        url: z.url({ protocol: /^https$/ }).max(2048),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .max(90)
    .nullable(),
});
const proof = z.string().regex(/^[0-9a-f]{64}$/);
const approval = z.object({ challenge: proof });
const pairing = poll.extend({
  verifier: proof,
  name: z.string().trim().min(1).max(80),
});
const progress = z.object({
  lease: z.uuid(),
  completed: z.int().min(0).max(40),
});
const submission = z.object({
  lease: z.uuid(),
  evidence: z.array(z.record(z.string(), z.string().max(300))).max(40),
});

@Controller("jobs-scraper/runners")
export class RunnerController {
  constructor(private readonly runners: RunnerService) {}

  @UseGuards(SessionGuard)
  @Get()
  @Header("Cache-Control", "no-store")
  list(@UserId() userId: string) {
    return this.runners.list(userId);
  }

  @UseGuards(SessionGuard)
  @Header("Cache-Control", "no-store")
  @Post("pairings")
  @HttpCode(204)
  pairing(
    @UserId() userId: string,
    @Headers("origin") origin: string,
    @Body(new ZodValidationPipe(approval)) input: z.infer<typeof approval>,
  ) {
    if (origin !== new URL(env.WEB_ORIGIN).origin)
      throw new ForbiddenException("Approve pairing from Quinchool.");
    return this.runners.pairing(userId, input.challenge);
  }

  @UseGuards(SessionGuard)
  @Delete(":id")
  @HttpCode(204)
  revoke(@UserId() userId: string, @Param("id") id: string) {
    return this.runners.revoke(userId, id);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  pair(@Body(new ZodValidationPipe(pairing)) input: z.infer<typeof pairing>) {
    return this.runners.pair(input.verifier, input.name, input.providers);
  }

  @Post("leases")
  @HttpCode(200)
  claim(
    @Headers("authorization") header: string,
    @Body(new ZodValidationPipe(poll)) input: z.infer<typeof poll>,
  ) {
    return this.runners.claim(header, input.providers, input.webSearch);
  }

  @Patch("leases/:id")
  renew(
    @Headers("authorization") header: string,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(progress)) input: z.infer<typeof progress>,
  ) {
    return this.runners.renew(header, id, input.lease, input.completed);
  }

  @Post("leases/:id/discovery")
  @HttpCode(200)
  discover(
    @Headers("authorization") header: string,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(discovery)) input: z.infer<typeof discovery>,
  ) {
    return this.runners.discover(
      header,
      id,
      input.lease,
      input.listings,
      input.stats,
      input.alertHtml,
    );
  }

  @Post("leases/:id/results")
  submit(
    @Headers("authorization") header: string,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(submission)) input: z.infer<typeof submission>,
  ) {
    return this.runners.submit(header, id, input.lease, input.evidence);
  }
}
