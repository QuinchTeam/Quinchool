import { Module } from "@nestjs/common";

import { RunnerGuard } from "./runner.guard";
import { RunnerRepository } from "./runner.repository";
import { RunnerController } from "./runner.controller";
import { RunnerService } from "./runner.service";
import { JobsScraperController } from "./jobs-scraper.controller";
import { JobsScraperService } from "./jobs-scraper.service";
import { JobsScraperRepository } from "./jobs-scraper.repository";

@Module({
  controllers: [JobsScraperController, RunnerController],
  providers: [
    JobsScraperService,
    JobsScraperRepository,
    RunnerService,
    RunnerRepository,
    RunnerGuard,
  ],
  exports: [JobsScraperService],
})
export class JobsScraperModule {}
