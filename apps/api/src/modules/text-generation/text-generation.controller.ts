import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { Quota } from "../../core/http/rate-limit.guard";

import { toHttpException } from "../../core/http/exception.filter";
import { TextGenerationService } from "./text-generation.service";
import {
  type TextGenerationValues,
  textGenerationSchema,
} from "./text-generation.contract";

// Session guards protect provider quota; these stateless calls return 200.
@Controller("text-generation")
export class TextGenerationController {
  constructor(private readonly service: TextGenerationService) {}

  @Post("generations")
  @Quota("AI_LIMIT")
  @HttpCode(200)
  async generate(
    @Body({ schema: textGenerationSchema })
    body: TextGenerationValues,
  ) {
    try {
      return await this.service.generateText(body);
    } catch (error) {
      throw toHttpException(error, {
        code: "TEXT_GENERATION_FAILED",
        message: "Failed to generate text",
      });
    }
  }

  @Post("prompt-enhancements")
  @Quota("AI_LIMIT")
  @HttpCode(200)
  async enhance(
    @Body({ schema: textGenerationSchema })
    body: TextGenerationValues,
  ) {
    try {
      return await this.service.enhancePrompt(body);
    } catch (error) {
      throw toHttpException(error, {
        code: "PROMPT_ENHANCEMENT_FAILED",
        message: "Failed to enhance prompt",
      });
    }
  }
}
