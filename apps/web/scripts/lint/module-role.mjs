import { basename, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../src/", import.meta.url));
const resource = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const hookRoles = new Set([
  "query",
  "mutation",
  "workflow",
  "selector",
  "form",
  "param",
  "context",
]);

// Classify a module once by folder and filename so naming and call-site checks agree.
export function moduleRole(filename) {
  const file = resolve(filename);
  if (!file.startsWith(src)) return;
  const [layer, owner, folder] = relative(src, file).split(sep);
  const area =
    layer === "features" ? folder : layer === "shared" ? owner : null;
  const name = basename(file);
  const [stem, suffix, ext, ...extra] = name.split(".");
  const hook = stem.startsWith("use-");
  const base = hook ? stem.slice(4) : stem;
  const valid = resource.test(base) && !extra.length;
  let role;
  if (area === "hooks") {
    if (
      valid &&
      hook &&
      hookRoles.has(suffix) &&
      (ext === "ts" || (suffix === "context" && ext === "tsx"))
    )
      role = suffix;
    if (
      valid &&
      !hook &&
      ext === "ts" &&
      (suffix === "query" || suffix === "mutation")
    )
      role = suffix + "Options";
    if (valid && layer === "shared" && hook && !ext && suffix === "ts")
      role = "browser";
  } else if (area === "store") {
    if (valid && hook && suffix === "store" && ext === "ts") role = "store";
  } else if (area === "api") {
    if (
      valid &&
      !hook &&
      ext === "ts" &&
      (suffix === "api" || suffix === "server")
    )
      role = suffix;
  } else if (
    !hook &&
    !hookRoles.has(suffix) &&
    suffix !== "api" &&
    suffix !== "store"
  ) {
    role = /\.server\.tsx?$/.test(name) ? "server" : "other";
  }
  return { area, layer, folder, role, base };
}
