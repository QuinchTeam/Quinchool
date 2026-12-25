import { isDeepStrictEqual } from "node:util";
import { parse } from "postcss";
import { commentPolicy } from "../../../../scripts/lint/comment-policy.mjs";

const required = ["@theme inline", ":root", ".dark", "@layer base"];
const order = [
  "@import",
  "@custom-variant",
  ...required,
  "@utility",
  "overrides",
  "@keyframes",
];

function section(node) {
  if (node.name === "layer" || node.name === "theme")
    return `@${node.name} ${node.params}`;
  return node.selector ?? `@${node.name}`;
}

function tokenGroups(block) {
  const groups = [];
  const seen = new Set();
  for (const node of block.nodes) {
    if (node.type !== "decl" || !node.prop.startsWith("--"))
      throw node.error("Keep headings and other rules outside token groups.");
    const name = node.prop;
    if (seen.has(name)) throw node.error(`Duplicate token ${name}.`);
    seen.add(name);
    const gap = node.raws.before.split("\n").length - 1;
    if (gap > 2) throw node.error("Use one blank line between token groups.");
    if (!groups.length || gap === 2) groups.push([]);
    const group = groups.at(-1);
    if (name.endsWith("-foreground")) {
      const base =
        name === "--foreground" || name === "--color-foreground"
          ? name.replace("foreground", "background")
          : name.slice(0, -"-foreground".length);
      if (group.at(-1) !== base)
        throw node.error(`Place ${name} immediately after ${base}.`);
    }
    group.push(name);
  }
  return groups;
}

function checkGroup(block, groups, prefix) {
  const matches = (name) => name.startsWith(prefix);
  const found = groups.filter((group) => group.some(matches));
  if (found.length > 1 || (found.length && !found[0].every(matches)))
    throw block.error(`Keep ${prefix} tokens together in their own group.`);
}

function checkTheme(theme, light, dark) {
  const groups = tokenGroups(light);
  if (!isDeepStrictEqual(groups, tokenGroups(dark)))
    throw dark.error("Match :root token names, order and grouping in .dark.");
  checkGroup(light, groups, "--sidebar");

  const mappings = tokenGroups(theme);
  for (const prefix of ["--font-", "--radius-", "--spacing-a4-", "--animate-"])
    checkGroup(theme, mappings, prefix);
  for (const group of mappings) {
    if (
      group.some((name) => name.startsWith("--spacing")) &&
      !group.every((name) => name.startsWith("--spacing"))
    )
      throw theme.error("Keep spacing tokens separate from other families.");
  }

  // Some variables, such as --input-fill, have no Tailwind utility.
  const colors = mappings.filter((group) =>
    group.some((name) => name.startsWith("--color-")),
  );
  const exposed = new Set(colors.flat());
  const expected = groups
    .map((group) => group.map((name) => "--color-" + name.slice(2)))
    .map((group) => group.filter((name) => exposed.has(name)))
    .filter((group) => group.length);
  if (!isDeepStrictEqual(colors, expected))
    throw theme.error("Match @theme color groups to :root in the same order.");
  theme.walkDecls(/^--color-/, (node) => {
    const token = node.prop.replace(/^--color-/, "--");
    if (node.value !== `var(${token})`)
      throw node.error(`Map ${node.prop} to var(${token}).`);
  });
}

export function checkCss(css, file) {
  const root = parse(css, { from: file });
  const problem = commentPolicy();
  root.walkComments((node) => {
    const message = problem(
      node.source.start.line,
      node.source.end.line,
      node.text,
    );
    if (message) throw node.error(message);
  });
  root.walkDecls(/^background(?:-image)?$/, (node) => {
    if (/url\(\s*["']?data:image\/svg\+xml/i.test(node.value))
      throw node.error(
        "Store SVG backgrounds in public/textures/ and link by URL.",
      );
  });
  root.walkAtRules("layer", (layer) => {
    layer.walkRules(/:(?:-webkit-)?autofill\b/, (rule) => {
      throw rule.error(
        "Keep autofill overrides outside layers to beat ring-0.",
      );
    });
  });
  if (!/(^|\/)src\/app\/globals\.css$/.test(file)) return;

  const blocks = new Map();
  let previous = "@import";
  for (const node of root.nodes) {
    if (node.type === "comment") continue;
    const name = section(node);
    const current = order.includes(name) ? name : "overrides";
    if (order.indexOf(current) < order.indexOf(previous))
      throw node.error(`Place ${current} before ${previous}.`);
    if (required.includes(current) && blocks.has(current))
      throw node.error(`Merge duplicate ${current} blocks.`);
    const start = node.prev()?.type === "comment" ? node.prev() : node;
    if (
      start.prev() &&
      current !== "@import" &&
      start.raws.before.split("\n").length !== 3
    )
      throw start.error("Separate top-level rules with one blank line.");
    blocks.set(current, node);
    previous = current;
  }
  for (const name of required) {
    if (!blocks.has(name)) throw root.error(`Missing ${name} block.`);
  }
  checkTheme(
    blocks.get("@theme inline"),
    blocks.get(":root"),
    blocks.get(".dark"),
  );
}
