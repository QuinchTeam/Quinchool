import { fileURLToPath } from "node:url";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "./web-lint.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

function example(file, code, messageId) {
  const filename = fileURLToPath(new URL("../src/" + file, import.meta.url));
  return messageId
    ? { filename, code, errors: [{ messageId }] }
    : { filename, code };
}

const entry = "features/jobs/index.ts";
const hook = "features/jobs/hooks/use-jobs.ts";
const page = "app/jobs/page.tsx";

new RuleTester().run("quinchool/features", plugin.rules.features, {
  valid: [
    example("shared/providers/theme-provider.tsx", 'import "next-themes"'),
    example(page, 'import "@/shared/providers/theme-provider"'),
    example(entry, 'export { Search } from "./components/search"'),
    example(entry, 'export type { Job } from "./types/jobs"'),
    example(page, 'import { Search } from "@/features/jobs"'),
    example(hook, 'import { fetchJobs } from "@/features/jobs/api/fetch"'),
    example(hook, 'import { download } from "@/features/resume"'),
    example(hook, 'import { apiUrl } from "@/shared/clients/http"'),
    example(
      "shared/components/ui/sidebar.tsx",
      'import "../../hooks/use-mobile"',
    ),
    example("shared/hooks/use-data.ts", 'import "../clients/http"'),
    example("shared/components/header.tsx", 'import "./ui/button"'),
  ],
  invalid: [
    example("shared/providers/query.tsx", 'import "@/features/jobs"', "shared"),
    example(
      "shared/utils/query.ts",
      'import "../providers/query"',
      "direction",
    ),
    example("features/jobs/lib/data.ts", "export const x = 1", "placement"),
    example(
      "features/jobs/components/lib/data.ts",
      "export const x = 1",
      "placement",
    ),
    example(
      "features/jobs/validations/job.ts",
      "export const x = 1",
      "placement",
    ),
    example(
      "features/jobs/schemas/job.ts",
      'import "../api/data"',
      "direction",
    ),
    example(
      "features/jobs/store/state.ts",
      'import "../components/job"',
      "direction",
    ),
    example(
      "features/jobs/api/jobs.ts",
      'import "../hooks/use-jobs"',
      "direction",
    ),
    example("shared/utils/format.ts", 'import "../clients/http"', "direction"),
    example(
      "shared/clients/http.ts",
      'import "../observability/operation"',
      "direction",
    ),
    example(
      "shared/observability/traces.ts",
      'import "../clients/auth"',
      "direction",
    ),
    example("lib/utils.ts", "export const x = 1", "placement"),
    example("shared/helpers.ts", "export const x = 1", "placement"),
    example("shared/components/nav.tsx", 'import "../../app/layout"', "shared"),
    example(
      "shared/clients/http.ts",
      'export * from "../hooks/use-data"',
      "direction",
    ),
    example(
      "shared/hooks/use-data.ts",
      'import("@/shared/components/header")',
      "direction",
    ),
    example("shared/components/ui/card.tsx", 'import "../header"', "primitive"),
    example(
      "shared/utils/job.ts",
      'import type { Job } from "@/features/jobs"',
      "shared",
    ),
    example("features/jobs.ts", "export const jobs = []", "structure"),
    example("features/jobs/query.ts", "export const jobs = []", "structure"),
    example(
      page,
      'import { Search } from "@/features/jobs/components/search"',
      "public",
    ),
    example(
      hook,
      'import type { Data } from "../../resume/types/jobs"',
      "public",
    ),
    example(hook, 'import("@/features/resume/pdf/render")', "public"),
    example(
      entry,
      'export { pdf } from "@/features/resume/pdf/render"',
      "public",
    ),
    example(entry, 'export * from "./types/jobs"', "named"),
    example(entry, "export default function Search() {}", "named"),
    example(hook, 'import { Search } from ".."', "self"),
    example(hook, 'import { Search } from "@/features/jobs"', "self"),
    example(hook, 'import "@/app/jobs/page"', "app"),
    example(
      "shared/hooks/use-text.ts",
      'import { generate } from "@/features/jobs"',
      "shared",
    ),
  ],
});

const types = "features/jobs/types/jobs.ts";
const pure = "features/jobs/matching/score.pure.ts";
const server = "features/dashboard/api/load.server.ts";
new RuleTester().run(
  "quinchool/module-constraints",
  plugin.rules["module-constraints"],
  {
    valid: [
      example(
        types,
        'import type { Job } from "./job"; export type Jobs = Job[]',
      ),
      example(types, "export interface Job { title: string }"),
      example(pure, "export const score = (n: number) => Math.round(n)"),
      example(
        hook,
        '"use client"; import type { Job } from "../api/jobs.server"',
      ),
      example(server, 'import "server-only"; export async function load() {}'),
    ],
    invalid: [
      example(types, "export const value = 1", "types"),
      example(types, "export enum State { Open }", "types"),
      example(types, 'import "./effect"', "types"),
      example(pure, "Date.now()", "pure"),
      example(pure, "Math.random()", "pure"),
      example(pure, "new Date()", "pure"),
      example(server, "export async function load() {}", "server"),
      example(hook, '"use client"; import("../api/jobs.server")', "client"),
      example(hook, '"use client"; import "../api/jobs.server"', "client"),
    ],
  },
);
