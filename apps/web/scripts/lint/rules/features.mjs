import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../../src/", import.meta.url));
// Limit each shared folder to lower-level dependencies so UI and clients stay independent.
const sharedDependencies = new Map([
  ["components", ["components", "hooks", "clients", "observability", "utils"]],
  ["providers", ["providers", "hooks", "clients", "observability", "utils"]],
  ["hooks", ["hooks", "clients", "observability", "utils"]],
  ["clients", ["clients", "observability", "utils"]],
  ["observability", ["observability", "clients", "utils"]],
  ["utils", ["utils"]],
]);
const featureFolders = new Set([
  "components",
  "hooks",
  "api",
  "schemas",
  "store",
  "types",
  "constants",
  "utils",
  "matching",
  "tailoring",
  "scenes",
  "pdf",
  "models",
]);
// Keep domain calculations independent of React, transport and mutable stores.
const independent = new Set([
  "schemas",
  "utils",
  "constants",
  "matching",
  "tailoring",
  "models",
]);
const sideEffects = new Set([
  "api",
  "clients",
  "observability",
  "components",
  "hooks",
  "store",
  "pdf",
  "providers",
]);

// Check ownership for relative imports, path aliases, lazy imports and re-exports.
export const features = {
  meta: {
    type: "problem",
    messages: {
      public:
        "Import from @/features/{{name}}. Keep implementation files private.",
      self: "Import the implementation directly inside its own feature.",
      shared:
        "Shared code cannot depend on app or feature code. Pass data in from the caller.",
      placement:
        "Use a responsibility folder under shared or features. Avoid lib and validations.",
      direction: "This module cannot depend on {{name}}.",
      primitive: "UI primitives cannot depend on higher-level components.",
      app: "Only routes can depend on src/app.",
      named: "Use explicit named exports in the feature interface.",
      structure:
        "Keep index.ts at the feature root. Group implementations by responsibility.",
    },
  },
  create(context) {
    const file = resolve(context.filename);
    if (!file.startsWith(src)) return {};
    const parts = relative(src, file).split(sep);
    const [layer, owner, ...path] = parts;
    const inFeature = layer === "features";
    const entry = inFeature && path.join("/") === "index.ts";
    const area = inFeature ? path[0] : layer === "shared" ? owner : null;

    function check(node) {
      const source = node.source?.value;
      if (typeof source !== "string") return;
      if (!source.startsWith("@/") && !source.startsWith(".")) return;
      const target = source.startsWith("@/")
        ? resolve(src, source.slice(2))
        : resolve(dirname(file), source);
      const [folder, name, ...rest] = relative(src, target).split(sep);
      const report = (messageId) =>
        context.report({ node, messageId, data: { name: name ?? source } });
      if (layer === "shared" && folder !== "shared") return report("shared");
      if (folder === "app" && layer !== "app") return report("app");
      // Only consumers outside a feature use its public index. Internal modules import the owner directly.
      if (folder === "features") {
        if (inFeature && owner === name) {
          if (!rest.length || ["index", "index.ts"].includes(rest.join("/")))
            return report("self");
        } else if (!inFeature && layer !== "app") return report("shared");
        else if (!name || source !== "@/features/" + name)
          return report("public");
      }
      // Shared code must work without app routes or feature knowledge.
      if (layer === "shared") {
        if (!sharedDependencies.get(owner)?.includes(name))
          return report("direction");
        if (
          owner === "components" &&
          path[0] === "ui" &&
          name === "components" &&
          rest[0] !== "ui"
        )
          return report("primitive");
        if (
          owner === "components" &&
          path[0] === "ui" &&
          ["clients", "observability"].includes(name)
        )
          return report("direction");
        if (
          owner === "observability" &&
          name === "clients" &&
          !["http", "http.ts"].includes(rest[0])
        )
          return report("direction");
        if (owner === "clients" && path[0] === "http.ts" && name !== "utils")
          return report("direction");
      }
      // Only runtime imports can introduce these side effects.
      if (node.importKind === "type" || node.exportKind === "type") return;
      const dependency = folder === "features" ? rest[0] : name;
      if (
        (independent.has(area) || file.endsWith(".pure.ts")) &&
        sideEffects.has(dependency)
      )
        return report("direction");
      if (
        area === "api" &&
        ["hooks", "components", "providers", "store"].includes(dependency)
      )
        return report("direction");
      if (area === "store" && ["components", "providers"].includes(dependency))
        return report("direction");
    }

    return {
      // Use responsibility folders and keep feature indexes at the feature root.
      Program(node) {
        if (
          parts
            .slice(0, -1)
            .some((part) => part === "lib" || part === "validations") ||
          sharedDependencies.has(layer) ||
          (layer === "shared" &&
            (!sharedDependencies.has(owner) || !path.length))
        ) {
          context.report({ node, messageId: "placement" });
        } else if (
          inFeature &&
          !entry &&
          (path.length < 2 || !featureFolders.has(path[0]))
        ) {
          context.report({ node, messageId: "structure" });
        }
      },
      ImportDeclaration: check,
      ImportExpression: check,
      ExportNamedDeclaration: check,
      // Require explicit names so implementation details stay private.
      ExportAllDeclaration(node) {
        if (entry) context.report({ node, messageId: "named" });
        else check(node);
      },
      ExportDefaultDeclaration(node) {
        if (entry) context.report({ node, messageId: "named" });
      },
    };
  },
};
