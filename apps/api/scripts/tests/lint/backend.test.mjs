import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import plugin from "../../lint/index.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const source = (file) =>
  fileURLToPath(new URL("../../../src/" + file, import.meta.url));
function example(file, code, ...ids) {
  const filename = source(file);
  return ids.length
    ? { filename, code, errors: ids.map((messageId) => ({ messageId })) }
    : { filename, code };
}

const controller = "modules/jobs/jobs.controller.ts";
const service = "modules/jobs/jobs.service.ts";
const repository = "modules/jobs/jobs.repository.ts";
const rules = plugin.rules;
new RuleTester().run("quinchool-api/boundaries", rules.boundaries, {
  valid: [
    example(controller, 'import { JobsService } from "./jobs.service"'),
    example(
      "modules/jobs-scraper/technologies.contract.ts",
      'import catalog from "@quinchool/job-technologies"',
    ),
    example(
      repository,
      'import { PrismaService } from "../../core/database/prisma/prisma.service"',
    ),
    example(
      service,
      'import { ProfileService } from "../profile/profile.service"',
    ),
    example("../test/core/http/exception.filter.test.ts", "export {}"),
  ],
  invalid: [
    example("modules/jobs/helpers.ts", "export {}", "structure"),
    example("modules/jobs/Jobs.service.ts", "export {}", "structure"),
    example(
      "modules/profile/profile.contract.ts",
      'import catalog from "@quinchool/job-technologies"',
      "outside",
    ),
    example(
      "modules/jobs-scraper/jobs-scraper.service.ts",
      'import catalog from "@quinchool/job-technologies"',
      "outside",
    ),
    example(
      "modules/jobs-scraper/technologies.contract.ts",
      'import catalog from "@quinchool/job-technologies/other"',
      "outside",
    ),
    example(
      controller,
      'import { JobsRepository } from "./jobs.repository"',
      "direction",
    ),
    example(
      service,
      'import { PrismaService } from "../../core/database/prisma/prisma.service"',
      "database",
    ),
    example(service, 'import("../profile/profile.repository")', "owner"),
    example(
      service,
      'export * from "../profile/private/profile.types"',
      "owner",
    ),
    example(
      "core/http/response.ts",
      'import "../../modules/jobs/jobs.service"',
      "layer",
    ),
    example(
      "modules/jobs/jobs.contract.ts",
      'import { Injectable } from "@nestjs/common"',
      "contract",
    ),
    example(service, 'fetch("https://example.org")', "client"),
    example(repository, 'db.$executeRawUnsafe("sql")', "database"),
    example(service, 'import "../../../../web/src/example"', "outside"),
    example("../test/modules/jobs/missing.test.ts", "export {}", "test"),
  ],
});

const route = (body, prefix = "jobs") =>
  'import { schema } from "./jobs.contract"; @Controller("' +
  prefix +
  '") class JobsController { ' +
  body +
  " }";
new RuleTester().run("quinchool-api/http", rules.http, {
  valid: [
    example(
      controller,
      route("@Post() create(@Body({schema}) value: Input) {}"),
    ),
    example(
      controller,
      route('@Get(":id") byId(@Param("id", {schema}) id: string) {}'),
    ),
    example(
      controller,
      route(
        '@Post("scans") @Quota("SCAN_LIMIT") @HttpCode(202) scan() {}',
        "jobs-scraper",
      ),
    ),
    example(
      controller,
      route(
        '@Post("web-errors") @Quota("TELEMETRY_LIMIT") @HttpCode(204) report(@Body({schema}) failure: Input) {}',
        "observability",
      ),
    ),
    example(
      controller,
      route(
        '@Post("leases") @RunnerAuth() claim(@Device() device: Device) {}',
        "jobs-scraper/runners",
      ),
    ),
    example(
      "app.controller.ts",
      '@Controller() class App { @Get("health") @Public() health() {} }',
    ),
  ],
  invalid: [
    example(controller, route("@Get() @Public() list() {}"), "auth"),
    example(
      controller,
      route('@Post("web-errors") @HttpCode(204) report() {}', "observability"),
      "quota",
    ),
    example(
      controller,
      'import { Public as Skip } from "../../core/auth/session.guard"; ' +
        route("@Get() @Skip() list() {}"),
      "auth",
    ),
    example(controller, route('@Get("get-jobs") list() {}'), "route"),
    example(
      controller,
      route("@Post() create(@Body() body: Input) {}"),
      "input",
    ),
    example(
      controller,
      route("@Get() list(@Query({schema}) params: unknown) {}"),
      "input",
    ),
    example(
      controller,
      route("@Get() list(@Body({schema}) body: Input) {}"),
      "body",
    ),
    example(
      controller,
      route("@Get() list(@Req() request: Request) {}"),
      "raw",
    ),
    example(
      controller,
      route('@Post("scans") @HttpCode(202) scan() {}', "jobs-scraper"),
      "quota",
    ),
    example(
      controller,
      route('@Post("scans") @Quota("SCAN_LIMIT") scan() {}', "jobs-scraper"),
      "accepted",
    ),
    example(
      controller,
      route('@Post("leases") claim() {}', "jobs-scraper/runners"),
      "auth",
    ),
    example(service, route("@Get() list() {}"), "file"),
    example(service, "const bypass = () => applyDecorators(Public());", "auth"),
  ],
});

const boot = readFileSync(source("bootstrap.ts"), "utf8");
const app = readFileSync(source("app.module.ts"), "utf8");
const worker = readFileSync(source("../worker.mjs"), "utf8");
new RuleTester().run("quinchool-api/bootstrap", rules.bootstrap, {
  valid: [
    example("bootstrap.ts", boot),
    example("app.module.ts", app),
    example("../worker.mjs", worker),
  ],
  invalid: [
    example(
      "../worker.mjs",
      worker.replace("bootstrap(env)", "bootstrap()"),
      "worker",
    ),
    example(
      "../worker.mjs",
      worker.replace("env.SCANS", "env.MISSING"),
      "worker",
    ),
    example(
      "bootstrap.ts",
      boot.replace("limits.bind(bindings)", "limits.bind({})"),
      "middleware",
    ),
    example(
      "app.module.ts",
      app.replace("useExisting", "useClass"),
      "providers",
    ),
    example(
      "app.module.ts",
      app.replaceAll("SessionGuard", "MissingGuard"),
      "providers",
    ),
    example(
      "bootstrap.ts",
      boot.replace("useSecurityHeaders", "missing"),
      "middleware",
    ),
    example(
      "bootstrap.ts",
      boot.replace("enableCsrfProtection", "missing"),
      "middleware",
    ),
    example(
      "bootstrap.ts",
      boot.replace("bodyParser: false", "bodyParser: true"),
      "middleware",
    ),
    example("bootstrap.ts", boot.replace("5mb", "500mb"), "middleware"),
    example(
      "bootstrap.ts",
      boot.replaceAll("boundedAuth", "missing"),
      "middleware",
    ),
    example(
      "bootstrap.ts",
      boot.replaceAll("requestFormat", "missing"),
      "middleware",
    ),
  ],
});

new RuleTester().run("quinchool-api/telemetry", rules.telemetry, {
  valid: [
    example(
      service,
      'observeDomain("jobs-scraper.persist", save, {listingCount: jobs.length})',
    ),
    example(
      service,
      'domainLog("warn","jobs-scraper.expired",{scanId,errorType:"ScanDeadline"})',
    ),
  ],
  invalid: [
    example(service, 'domainLog("info", name)', "name"),
    example(service, 'observeDomain("jobs-scraper." + id, run)', "name"),
    example(
      service,
      'import {domainLog as log} from "@quinchool/observability/server"; log("warn","jobs.failed",{email})',
      "sensitive",
    ),
    example(
      service,
      'domainLog("warn","jobs.failed",{...request})',
      "sensitive",
    ),
    example(
      service,
      'domainLog("warn","jobs.failed",{errorType: error.message})',
      "sensitive",
    ),
    example(service, 'import { Logger } from "@nestjs/common"', "logger"),
  ],
});

const scans = "modules/jobs-scraper/jobs-scraper.repository.ts";
new RuleTester().run("quinchool-api/leases", rules.leases, {
  valid: [
    example(
      scans,
      "db.jobScraperConfig.updateMany({where: activeLease(userId,scanId,lease),data})",
    ),
    example(
      scans,
      "db.jobScraperConfig.updateMany({where: {...activeLease(userId,scanId,lease),scanDeviceId:id},data})",
    ),
    example(scans, "db.jobScraperConfig.findUnique({where: {userId}})"),
    example(
      scans,
      'class Repository { currentConfig() { db.jobScraperConfig.updateMany({where:{userId,activeScanId:scanId,scanStatus:"RUNNING",scanDeadline:{lte:now}},data}) } }',
    ),
  ],
  invalid: [
    example(
      scans,
      'class Repository { currentConfig() { db.jobScraperConfig.updateMany({where:{userId,scanStatus:"RUNNING"},data}) } }',
      "write",
    ),
    example(
      scans,
      "db.jobScraperConfig.update({where:{userId},data})",
      "write",
    ),
    example(
      scans,
      "db.jobScraperConfig.updateMany({where:{userId,activeScanId:scanId},data})",
      "write",
    ),
    example(
      scans,
      "db.jobScraperConfig.updateMany({where:{...activeLease(userId,scanId,lease),scanLeaseId:null},data})",
      "write",
    ),
    example(
      scans,
      "function activeLease(userId,scanId,lease) {return {userId,activeScanId:scanId,scanLeaseId:lease}}",
      "predicate",
    ),
  ],
});
