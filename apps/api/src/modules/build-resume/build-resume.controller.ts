import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { Quota } from "../../core/http/rate-limit.guard";

import { UserId } from "../../core/auth/session.guard";
import { toHttpException } from "../../core/http/exception.filter";
import {
  type BuildResumeValues,
  buildResumeSchema,
} from "./build-resume.contract";
import {
  BuildResumeService,
  type TailoredResume,
} from "./build-resume.service";

@Controller("build-resume")
export class BuildResumeController {
  constructor(private readonly buildResume: BuildResumeService) {}

  // Tailoring creates no resource, so return 200.
  @Post("tailored-resumes")
  @Quota("AI_LIMIT")
  @HttpCode(200)
  async tailor(
    @UserId() userId: string,
    @Body({ schema: buildResumeSchema }) body: BuildResumeValues,
  ): Promise<TailoredResume> {
    try {
      return await this.buildResume.tailor(userId, body);
    } catch (error) {
      throw toHttpException(error, {
        code: "RESUME_BUILD_FAILED",
        message: "Failed to build resume",
      });
    }
  }
}
