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
    example(entry, 'export { Search } from "./components/search"'),
    example(entry, 'export type { Job } from "./lib/types"'),
    example(page, 'import { Search } from "@/features/jobs"'),
    example(hook, 'import { fetchJobs } from "@/features/jobs/lib/fetch"'),
    example(hook, 'import { download } from "@/features/resume"'),
    example(hook, 'import { apiUrl } from "@/lib/api"'),
  ],
  invalid: [
    example("features/jobs.ts", "export const jobs = []", "structure"),
    example("features/jobs/query.ts", "export const jobs = []", "structure"),
    example(
      page,
      'import { Search } from "@/features/jobs/components/search"',
      "public",
    ),
    example(
      hook,
      'import type { Data } from "../../resume/lib/types"',
      "public",
    ),
    example(hook, 'import("@/features/resume/lib/pdf")', "public"),
    example(entry, 'export { pdf } from "@/features/resume/lib/pdf"', "public"),
    example(entry, 'export * from "./lib/types"', "named"),
    example(entry, "export default function Search() {}", "named"),
    example(hook, 'import { Search } from ".."', "self"),
    example(hook, 'import { Search } from "@/features/jobs"', "self"),
    example(hook, 'import "@/app/jobs/page"', "app"),
    example(
      "hooks/use-text.ts",
      'import { generate } from "@/features/jobs"',
      "shared",
    ),
  ],
});
