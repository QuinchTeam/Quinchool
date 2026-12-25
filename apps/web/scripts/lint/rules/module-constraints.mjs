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

// Separate type declarations, server code and deterministic helpers from client side effects.
export const moduleConstraints = {
  meta: {
    type: "problem",
    messages: {
      types:
        "Use only type declarations, import type and export type in types/.",
      server: "Add import 'server-only' to the server implementation.",
      action: "Keep mutations in apps/api. Call them from a feature hook.",
      client: "Client modules cannot import server implementations.",
      forward:
        "Remove this pass-through wrapper. Use the original function or component directly.",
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
    // Reject static imports, dynamic imports and re-exports of server code from client modules.
    function checkClientImport(node) {
      if (!client || node.importKind === "type" || node.exportKind === "type")
        return;
      const source = node.source?.value;
      if (source === "server-only" || /\.server(?:\.tsx?)?$/.test(source)) {
        context.report({ node, messageId: "client" });
      }
    }
    // Report only exact forwarding. Defaults, changed arguments and extra props can carry real behavior.
    function checkForwarding(node) {
      if (
        node.async ||
        node.generator ||
        node.returnType ||
        node.typeParameters
      )
        return;
      const param = node.params[0];
      const body = node.body;
      const result =
        body.type === "BlockStatement"
          ? body.body.length === 1 && body.body[0].type === "ReturnStatement"
            ? body.body[0].argument
            : null
          : body;
      if (!result || !node.params.length) return;
      if (
        result.type === "CallExpression" &&
        result.callee.type === "Identifier" &&
        !/^use[A-Z]/.test(result.callee.name) &&
        !result.typeArguments &&
        node.params.length === result.arguments.length &&
        node.params.every(
          (arg, i) =>
            arg.type === "Identifier" &&
            !arg.typeAnnotation &&
            result.arguments[i].type === "Identifier" &&
            arg.name === result.arguments[i].name,
        )
      ) {
        context.report({ node, messageId: "forward" });
      }
      if (result.type !== "JSXElement" || node.params.length !== 1) return;
      const { attributes } = result.openingElement;
      if (
        attributes.length !== 1 ||
        attributes[0].type !== "JSXSpreadAttribute"
      )
        return;
      const spread = attributes[0].argument.name;
      const children = result.children.filter(
        (child) => child.type !== "JSXText" || child.value.trim(),
      );
      if (
        param.type === "Identifier" &&
        param.name === spread &&
        !children.length
      )
        context.report({ node, messageId: "forward" });
      if (
        param.type === "ObjectPattern" &&
        param.properties.length === 2 &&
        param.properties[0].key?.name === "children" &&
        param.properties[0].value?.name === "children" &&
        param.properties[1].argument?.name === spread &&
        children.length === 1 &&
        children[0].expression?.name === "children"
      )
        context.report({ node, messageId: "forward" });
    }
    return {
      FunctionDeclaration: checkForwarding,
      "VariableDeclarator > ArrowFunctionExpression": checkForwarding,
      Program(node) {
        // Files under types/ must disappear at runtime.
        if (types) {
          for (const statement of node.body) {
            if (!typeOnly(statement))
              context.report({ node: statement, messageId: "types" });
          }
        }
        // Require the server-only marker even if no client currently imports this module.
        const marker = node.body.find(
          (s) =>
            s.type === "ImportDeclaration" &&
            s.source.value === "server-only" &&
            s.importKind !== "type",
        );
        if (server && !marker) context.report({ node, messageId: "server" });
        client = node.body.some((s) => s.directive === "use client");
      },
      // Web writes go through the API. A server action would bypass that boundary.
      ExpressionStatement(node) {
        if (node.directive === "use server")
          context.report({ node, messageId: "action" });
      },
      ImportDeclaration: checkClientImport,
      ImportExpression: checkClientImport,
      ExportNamedDeclaration: checkClientImport,
      ExportAllDeclaration: checkClientImport,
      // Pure functions receive time and randomness from the caller.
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
      // An explicit date is deterministic. An empty constructor reads the system clock.
      NewExpression(node) {
        if (pure && node.callee.name === "Date" && !node.arguments.length)
          context.report({ node, messageId: "pure" });
      },
    };
  },
};
