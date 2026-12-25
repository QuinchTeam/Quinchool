import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function check(t, files) {
  const directory = mkdtempSync(join(tmpdir(), "quinchool-comments-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const paths = Object.entries(files).map(([name, source]) => {
    const path = join(directory, name);
    writeFileSync(path, source);
    return path;
  });
  return spawnSync(
    process.execPath,
    ["scripts/lint/check-comments.mjs", ...paths],
    {
      encoding: "utf8",
    },
  );
}

test("preserves runtime text, directives, notices and one-line constraints", (t) => {
  const result = check(t, {
    "worker.ts": `#!/usr/bin/env node
// Workers cannot share a socket across requests.
/* @license Example
 * All rights reserved. */
// @ts-expect-error External declaration omits this property.
const url = "https://example.test/#TODO";
const pattern = /[/][/]/;
// A retry can charge the same account twice.
const message = \`/* shortcut: for now */\`;`,
    "limits.ts": `const soft = 5; // Leave time to flush pending writes.
const hard = 10; // The host terminates the request here.`,
    "example.tsx": `const node = <div>{/* Safari needs a mounted focus target. */}</div>;`,
    "page.html": '<script>const label = "<!-- TODO -->";</script>',
    "service.py": `# -*- coding: utf-8 -*-
# ruff: noqa: F401
prompt = """# TODO
# do this later"""

@router.get("/")
def read():
    """API metadata
    shown to callers."""
    return prompt  # noqa: F401
`,
  });
  assert.equal(result.status, 0, result.stderr);
});

test("reports source locations across languages without scanning string contents", (t) => {
  const result = check(t, {
    "shortcuts.tsx": `const title = "🪴 // TODO";
const node = <p>{/* shortcut: fix later */}</p>;`,
    "stacked.ts": "// First part.\n// Second part.",
    "block.mjs": "/* First\nsecond */",
    "config.jsonc": '{ "url": "https://example.test" /* TODO */ }',
    "page.html": "<!-- === Options === -->",
    "code.py": "value = 1\n# value = 2",
    "helper.py": 'def helper():\n    """One\ntwo"""\n    pass',
    "limit.js": "// " + "x".repeat(111),
  });
  assert.equal(result.status, 1);
  for (const location of [
    "shortcuts.tsx:2:",
    "stacked.ts:2:",
    "block.mjs:1:",
    "config.jsonc:1:",
    "page.html:1:",
    "code.py:2:",
    "helper.py:2:",
    "limit.js:1:",
  ]) {
    assert.ok(result.stderr.includes(location), result.stderr);
  }
  assert.doesNotMatch(result.stderr, /shortcuts\.tsx:1:/);
});
