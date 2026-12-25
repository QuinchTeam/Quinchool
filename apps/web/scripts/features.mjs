import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src/", import.meta.url));

export const features = {
  meta: {
    type: "problem",
    messages: {
      public:
        "Import from @/features/{{name}}. Keep implementation files private.",
      self: "Import the implementation directly inside its own feature.",
      shared:
        "Shared code cannot depend on features. Pass data in or move the dependency to shared code.",
      app: "Only routes can depend on src/app.",
      named: "Use explicit named exports in the feature interface.",
      structure:
        "Keep index.ts at the feature root. Put implementations in components, hooks, lib, store or validations.",
    },
  },
  create(context) {
    const file = resolve(context.filename);
    if (!file.startsWith(src)) return {};
    const [layer, owner, ...path] = relative(src, file).split(sep);
    const inFeature = layer === "features";
    const entry = inFeature && path.join("/") === "index.ts";
    const folders = ["components", "hooks", "lib", "store", "validations"];

    function check(node) {
      const source = node.source?.value;
      if (typeof source !== "string") return;
      if (!source.startsWith("@/") && !source.startsWith(".")) return;
      const target = source.startsWith("@/")
        ? resolve(src, source.slice(2))
        : resolve(dirname(file), source);
      const [folder, name, ...rest] = relative(src, target).split(sep);
      if (folder === "app" && layer !== "app") {
        context.report({ node, messageId: "app" });
      }
      if (folder !== "features" || !name) return;
      if (inFeature && owner === name) {
        if (!rest.length || ["index", "index.ts"].includes(rest.join("/"))) {
          context.report({ node, messageId: "self" });
        }
      } else if (!inFeature && layer !== "app") {
        context.report({ node, messageId: "shared" });
      } else if (source !== "@/features/" + name) {
        context.report({ node, messageId: "public", data: { name } });
      }
    }

    return {
      Program(node) {
        if (
          inFeature &&
          !entry &&
          (path.length < 2 || !folders.includes(path[0]))
        ) {
          context.report({ node, messageId: "structure" });
        }
      },
      ImportDeclaration: check,
      ImportExpression: check,
      ExportNamedDeclaration: check,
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
