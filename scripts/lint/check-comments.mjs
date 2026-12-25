import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseSync } from "vite-plus";
import { commentPolicy } from "./comment-policy.mjs";

// Report each violation at its source line and fail the check if any comment violates policy.
function check(file, comments) {
  const problem = commentPolicy();
  for (const comment of comments) {
    const message = problem(...comment);
    if (!message) continue;
    console.error(`${file}:${comment[0]}: ${message}`);
    process.exitCode = 1;
  }
}

// Parse comments as syntax so URLs and strings cannot trigger comment rules.
function scriptComments(file, source) {
  const json = file.endsWith(".jsonc");
  const input = json ? `(${source}\n)` : source;
  const { comments, errors } = parseSync(json ? "config.js" : file, input);
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  if (input.startsWith("#!") && comments[0]?.start === 0) comments.shift();
  let line = 1;
  let offset = 0;
  return comments.map(({ start, end, value }) => {
    line += input.slice(offset, start).split("\n").length - 1;
    const first = line;
    line += input.slice(start, end).split("\n").length - 1;
    offset = end;
    const prefix = input.slice(input.lastIndexOf("\n", start) + 1, start);
    const trailing = !/^\s*\{?\s*$/.test(prefix);
    return [first, line, value, trailing];
  });
}

const files = process.argv.slice(2);
// Without staged paths, check tracked and untracked app files that still exist.
if (!files.length) {
  const tracked = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "apps"],
    { encoding: "utf8" },
  );
  files.push(...tracked.split("\0").filter((file) => file && existsSync(file)));
}

const other = [];
for (const file of files) {
  if (/\.(?:[cm]?[jt]sx?|jsonc)$/.test(file))
    check(file, scriptComments(file, readFileSync(file, "utf8")));
  else if (/\.(?:py|html?)$/.test(file) || file.endsWith("Dockerfile"))
    other.push(file);
}

if (other.length) {
  const windows = process.platform === "win32";
  const local = windows
    ? "apps/ai/.venv/Scripts/python.exe"
    : "apps/ai/.venv/bin/python";
  const python = existsSync(local) ? local : windows ? "python" : "python3";
  const result = execFileSync(python, ["scripts/lint/read-comments.py"], {
    input: JSON.stringify(other),
    encoding: "utf8",
  });
  for (const [file, comments] of JSON.parse(result)) check(file, comments);
}
