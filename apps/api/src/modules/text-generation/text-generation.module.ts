import { Module } from "@nestjs/common";

import { TextGenerationService } from "./text-generation.service";
import { TextGenerationController } from "./text-generation.controller";

@Module({
  providers: [TextGenerationService],
  controllers: [TextGenerationController],
})
export class TextGenerationModule {}
