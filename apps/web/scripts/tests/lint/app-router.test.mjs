import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";

import { appRouter } from "../../lint/rules/app-router.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const serverFiles = [
  "page",
  "layout",
  "template",
  "loading",
  "not-found",
  "global-not-found",
  "forbidden",
  "unauthorized",
  "default",
];
const boundaries = ["error", "global-error"];
const composed = "export default () => <main><Header /><Content /></main>";
const client = '"use client"; ';
const wrapper = "export default function Page() { return <Screen />; }";

function fixture(file, code, messageId) {
  const filename = `src/app/(dashboard)/[id]/${file}.tsx`;
  return messageId
    ? { filename, code, errors: [{ messageId }] }
    : { filename, code };
}

new RuleTester().run("quinchool/app-router", appRouter, {
  valid: [
    ...serverFiles.map((file) => fixture(file, composed)),
    ...boundaries.map((file) => fixture(file, client + composed)),
    fixture("opengraph-image", "export default function Image() {}"),
    { filename: "src/app/robots.ts", code: "export default () => ({})" },
    fixture("page", wrapper),
  ],
  invalid: [
    fixture("widget", client + wrapper, "placement"),
    fixture("_components/sidebar", wrapper, "placement"),
    fixture("helpers", "export const value = 1", "placement"),
    ...serverFiles.map((file) => fixture(file, client + composed, "client")),
    ...boundaries.map((file) => fixture(file, composed, "boundary")),
    {
      filename: "src/app/api/jobs/route.ts",
      code: "export function GET() {}",
      errors: [{ messageId: "route" }],
    },
  ],
});
