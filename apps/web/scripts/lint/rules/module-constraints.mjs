import { sep, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../../src/", import.meta.url));

function typeOnly(node) {
  switch (node.type) {
    case "TSTypeAliasDeclaration":
    case "TSInterfaceDeclaration":
      return true;
    case "ImportDeclaration":
      return node.importKind === "type";
    case "ExportNamedDeclaration":
      return (
        node.exportKind === "type" ||
        (node.declaration && typeOnly(node.declaration))
      );
    case "ExportAllDeclaration":
      return node.exportKind === "type";
    default:
      return false;
  }
}

export const moduleConstraints = {
  meta: {
    type: "problem",
    messages: {
      types:
        "Use only type declarations, import type and export type in types/.",
      server: "Add import 'server-only' to the server implementation.",
      action: "Keep mutations in apps/api. Call them from a feature hook.",
      client: "Client modules cannot import server implementations.",
      pure: "Pass the clock, randomness or external data in as an argument.",
    },
  },
  create(context) {
    const file = resolve(context.filename);
    if (!file.startsWith(src)) return {};
    const types = file.includes(sep + "types" + sep);
    const server = /\.server\.tsx?$/.test(file);
    const pure = file.endsWith(".pure.ts");
    let client = false;
    function checkClientImport(node) {
      if (!client || node.importKind === "type" || node.exportKind === "type")
        return;
      const source = node.source?.value;
      if (source === "server-only" || /\.server(?:\.tsx?)?$/.test(source)) {
        context.report({ node, messageId: "client" });
      }
    }
    return {
      Program(node) {
        if (types) {
          for (const statement of node.body) {
            if (!typeOnly(statement))
              context.report({ node: statement, messageId: "types" });
          }
        }
        const marker = node.body.find(
          (s) =>
            s.type === "ImportDeclaration" &&
            s.source.value === "server-only" &&
            s.importKind !== "type",
        );
        if (server && !marker) context.report({ node, messageId: "server" });
        client = node.body.some((s) => s.directive === "use client");
      },
      ExpressionStatement(node) {
        if (node.directive === "use server")
          context.report({ node, messageId: "action" });
      },
      ImportDeclaration: checkClientImport,
      ImportExpression: checkClientImport,
      ExportNamedDeclaration: checkClientImport,
      ExportAllDeclaration: checkClientImport,
      CallExpression(node) {
        if (!pure) return;
        const { callee } = node;
        if (
          callee.name === "Date" ||
          (callee.object?.name === "Math" &&
            callee.property?.name === "random") ||
          (callee.object?.name === "Date" && callee.property?.name === "now")
        ) {
          context.report({ node, messageId: "pure" });
        }
      },
      NewExpression(node) {
        if (pure && node.callee.name === "Date" && !node.arguments.length)
          context.report({ node, messageId: "pure" });
      },
    };
  },
};
