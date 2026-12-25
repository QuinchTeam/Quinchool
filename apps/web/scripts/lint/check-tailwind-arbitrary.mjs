#!/usr/bin/env node
// Scan for arbitrary values and properties; arbitrary variants are allowed.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { checkCss } from "./check-css.mjs";

const ROOT = process.cwd();
const SCAN_DIRS = ["src"];
const SOURCE_EXT = /\.(?:[cm]?[jt]sx?|mdx?|css)$/;

const IGNORED = [
  "src/shared/components/ui/", // Vendored shadcn output.
  "scripts/lint/check-tailwind-arbitrary.mjs", // Contains forbidden syntax used in examples.
  "scripts/tests/lint/check-tailwind-arbitrary.test.mjs",
  "node_modules/",
  ".next/",
];

const UTILITY_CHAR = /[\w.!@%/.-]/;
const ARBITRARY_PROPERTY = /^(?:--|[a-zA-Z])[a-zA-Z0-9_-]*:[^\s]+$/;
const ALLOW = "tailwind-allow-arbitrary";

const toPosix = (p) => p.split(sep).join("/");
const isIgnored = (posixPath) =>
  IGNORED.some((frag) => posixPath.includes(frag));

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (isIgnored(`${toPosix(relative(ROOT, full))}/`)) continue;
      yield* walk(full);
    } else if (SOURCE_EXT.test(entry.name)) {
      yield full;
    }
  }
}

function collectFiles(args) {
  if (args.length > 0) {
    return args
      .filter(Boolean)
      .map((a) => (isAbsolute(a) ? a : resolve(ROOT, a)))
      .filter((f) => SOURCE_EXT.test(f))
      .filter((f) => !isIgnored(toPosix(relative(ROOT, f))));
  }
  const files = [];
  for (const dir of SCAN_DIRS) {
    const abs = join(ROOT, dir);
    try {
      if (statSync(abs).isDirectory()) files.push(...walk(abs));
    } catch {}
  }
  return files;
}

function findClosingBracket(line, start) {
  let depth = 0;

  for (let i = start; i < line.length; i += 1) {
    if (line[i] === "\\") {
      i += 1;
    } else if (line[i] === "[") {
      depth += 1;
    } else if (line[i] === "]") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }

  return -1;
}

// Reject custom property and utility values that bypass the shared token scale.
function findArbitraryValues(line) {
  const matches = [];

  for (let i = 0; i < line.length; i += 1) {
    if (line[i] !== "[") continue;

    const close = findClosingBracket(line, i);
    if (close === -1) continue;

    const content = line.slice(i + 1, close);
    const isUtilityValue = line[i - 1] === "-";
    const isProperty = ARBITRARY_PROPERTY.test(content);

    if (!isUtilityValue && !isProperty) continue;

    // Bracket groups followed by : are allowed variants, including nested selectors.
    if (line[close + 1] === ":") {
      i = close;
      continue;
    }

    let start = i;
    if (isUtilityValue) {
      while (start > 0 && UTILITY_CHAR.test(line[start - 1])) start -= 1;
      // A bare hyphen before a character class can appear in a regex. Tailwind values need a utility name.
      if (start === i - 1) continue;
    }

    matches.push({ index: start, text: line.slice(start, close + 1) });
    i = close;
  }

  return matches;
}

const files = collectFiles(process.argv.slice(2));
const violations = [];

for (const file of files) {
  const posix = toPosix(relative(ROOT, file));
  if (isIgnored(posix)) continue;

  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }

  // Validate CSS structure even if the file contains no Tailwind classes.
  if (posix.endsWith(".css")) {
    try {
      checkCss(text, posix);
    } catch (error) {
      if (error.name !== "CssSyntaxError") throw error;
      console.error(error.toString());
      process.exitCode = 1;
    }
  }

  text.split(/\r?\n/).forEach((line, i) => {
    // Only the marked line is exempt from the arbitrary value check.
    if (line.includes(ALLOW)) return;
    for (const match of findArbitraryValues(line)) {
      violations.push({
        file: posix,
        line: i + 1,
        col: match.index + 1,
        text: match.text,
      });
    }
  });
}

if (violations.length > 0) {
  console.error(
    `\n✖ Tailwind arbitrary values are not allowed (${violations.length} found).`,
  );
  console.error(
    "  Use a design-system token, or add one to @theme in src/app/globals.css.\n",
  );
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}:${v.col}  ${v.text}`);
  }
  console.error(
    `\n  Allowed: arbitrary *variants* (data-[...]:, [&_svg]:).` +
      `\n  Escape hatch (use sparingly): add "${ALLOW}" in a comment on the line.\n`,
  );
  process.exit(1);
}

if (!process.exitCode)
  console.log(
    `✓ CSS and Tailwind checks passed (${files.length} files scanned).`,
  );
