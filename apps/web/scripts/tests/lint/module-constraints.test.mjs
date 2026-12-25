import { fileURLToPath } from "node:url";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "../../lint/index.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

function example(file, code, messageId) {
  const filename = fileURLToPath(
    new URL("../../../src/" + file, import.meta.url),
  );
  return messageId
    ? { filename, code, errors: [{ messageId }] }
    : { filename, code };
}

const hook = "features/jobs/hooks/use-jobs.query.ts";
const page = "app/jobs/page.tsx";

const types = "features/jobs/types/jobs.ts";
const pure = "features/jobs/matching/score.pure.ts";
const server = "features/dashboard/api/load.server.ts";
new RuleTester().run(
  "quinchool/module-constraints",
  plugin.rules["module-constraints"],
  {
    valid: [
      example(
        page,
        'function App(props){ return <Theme {...props} defaultTheme="system"/> }',
      ),
      example(pure, "const normalize = value => format(value.trim())"),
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
      example(page, 'const label = "use server"'),
    ],
    invalid: [
      example(
        page,
        "function App(props){return <Theme {...props}/>}",
        "forward",
      ),
      example(
        page,
        "function App({children,...props}){return <Theme {...props}>{children}</Theme>}",
        "forward",
      ),
      example(pure, "const normalize = value => format(value)", "forward"),
      example(types, "export const value = 1", "types"),
      example(types, "export enum State { Open }", "types"),
      example(types, 'import "./effect"', "types"),
      example(pure, "Date.now()", "pure"),
      example(pure, "Math.random()", "pure"),
      example(pure, "new Date()", "pure"),
      example(server, "export async function load() {}", "server"),
      example(hook, '"use server"; export async function save() {}', "action"),
      example(page, 'async function save() { "use server"; }', "action"),
      example(hook, '"use client"; import("../api/jobs.server")', "client"),
      example(hook, '"use client"; import "../api/jobs.server"', "client"),
    ],
  },
);
