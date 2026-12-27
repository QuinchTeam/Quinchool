import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { Quota } from "../../core/http/rate-limit.guard";

import { UserId } from "../../core/auth/session.guard";
import { JobsScraperService } from "./jobs-scraper.service";
import {
  type ScanOptions,
  scanOptionsSchema,
  type ClassificationUpdate,
  classificationUpdateSchema,
  type JobScraperConfig,
  jobScraperConfigSchema,
  type JobScraperState,
  jobIdSchema,
  scanIdSchema,
} from "./jobs-scraper.contract";

@Controller("jobs-scraper")
export class JobsScraperController {
  constructor(private readonly jobsScraper: JobsScraperService) {}

  @Get()
  getState(@UserId() userId: string): Promise<JobScraperState> {
    return this.jobsScraper.getState(userId);
  }

  @Get("status")
  @Header("Cache-Control", "private, no-store")
  getScanStatus(@UserId() userId: string) {
    return this.jobsScraper.getScanStatus(userId);
  }

  @Get("jobs/:id")
  @Header("Cache-Control", "private, no-store")
  getJobDetails(
    @UserId() userId: string,
    @Param("id", { schema: jobIdSchema }) id: string,
  ) {
    return this.jobsScraper.getJobDetails(userId, id);
  }

  @Put("config")
  saveConfig(
    @UserId() userId: string,
    @Body({ schema: jobScraperConfigSchema })
    config: JobScraperConfig,
  ): Promise<JobScraperState> {
    return this.jobsScraper.saveConfig(userId, config);
  }

  @Patch("jobs/:id")
  updateClassification(
    @UserId() userId: string,
    @Param("id", { schema: jobIdSchema }) id: string,
    @Body({ schema: classificationUpdateSchema })
    update: ClassificationUpdate,
  ): Promise<JobScraperState> {
    return this.jobsScraper.updateClassification(userId, id, update);
  }

  // 202: the scan keeps running after this returns; clients poll GET until scan.status leaves RUNNING.
  @Post("scans")
  @Quota("SCAN_LIMIT")
  @HttpCode(202)
  scan(
    @UserId() userId: string,
    @Body({ schema: scanOptionsSchema }) options: ScanOptions,
  ): Promise<JobScraperState> {
    return this.jobsScraper.start(userId, options);
  }

  @Delete("scans/:id")
  cancel(
    @UserId() userId: string,
    @Param("id", { schema: scanIdSchema }) scanId: string,
  ) {
    return this.jobsScraper.cancel(userId, scanId);
  }
}
