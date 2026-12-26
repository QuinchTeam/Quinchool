import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { AUTH, createAuth } from "./core/auth/better-auth";
import { SessionGuard } from "./core/auth/session.guard";
import { PrismaService } from "./core/database/prisma/prisma.service";
import { RateLimitGuard } from "./core/http/rate-limit.guard";
import { validationPipe } from "./core/http/validation.pipe";
import { ApiExceptionFilter } from "./core/http/exception.filter";
import { ResponseInterceptor } from "./core/http/response.interceptor";

import { AppController } from "./app.controller";
import { BuildResumeModule } from "./modules/build-resume/build-resume.module";
import { CareerProfileModule } from "./modules/career-profile/career-profile.module";
import { ChatbotModule } from "./modules/chatbot/chatbot.module";
import { FinanceTrackerModule } from "./modules/finance-tracker/finance-tracker.module";
import { JobsScraperModule } from "./modules/jobs-scraper/jobs-scraper.module";
import { PrismaModule } from "./core/database/prisma/prisma.module";
import { ProfileModule } from "./modules/profile/profile.module";
import { TextGenerationModule } from "./modules/text-generation/text-generation.module";
import { ObservabilityModule } from "./modules/observability/observability.module";

@Module({
  providers: [
    { provide: AUTH, useFactory: createAuth, inject: [PrismaService] },
    { provide: APP_GUARD, useClass: SessionGuard },
    RateLimitGuard,
    { provide: APP_GUARD, useExisting: RateLimitGuard },
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
  controllers: [AppController],
  imports: [
    PrismaModule,
    BuildResumeModule,
    CareerProfileModule,
    ChatbotModule,
    FinanceTrackerModule,
    JobsScraperModule,
    ProfileModule,
    TextGenerationModule,
    ObservabilityModule,
  ],
})
export class AppModule {}
