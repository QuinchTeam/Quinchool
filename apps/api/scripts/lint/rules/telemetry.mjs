import contract from "../../../../../packages/observability/contract.json" with { type: "json" };

const allowed = new Set([
  "domain",
  "errorType",
  "scanId",
  "operation",
  ...contract.domainCounts,
  ...Object.keys(contract.domainOptions),
]);

// Names and attributes are exported. Keep payloads, errors and credentials out of both signals.
export const telemetry = {
  meta: {
    type: "problem",
    messages: {
      name: "Use a constant operation or event name. Put safe counts and codes in attributes.",
      sensitive:
        "Do not emit raw inputs, identities, credentials, URLs or exception messages. Use a count or error type.",
      logger:
        "Use the shared observability facade for correlated, sanitized logs and spans.",
    },
  },
  create(context) {
    const names = new Map();
    return {
      ImportDeclaration(node) {
        for (const spec of node.specifiers) {
          if (spec.imported) names.set(spec.local.name, spec.imported.name);
          if (
            node.source.value === "@nestjs/common" &&
            spec.imported?.name === "Logger"
          )
            context.report({ node: spec, messageId: "logger" });
        }
        if (
          /^(@opentelemetry\/|@sentry\/|node:console$|winston$|pino$)/.test(
            node.source.value,
          )
        )
          context.report({ node, messageId: "logger" });
      },
      CallExpression(node) {
        const callee = node.callee.name ?? node.callee.property?.name;
        const name = names.get(callee) ?? callee;
        if (!["domainLog", "observeDomain"].includes(name)) return;
        const event = node.arguments[name === "domainLog" ? 1 : 0];
        if (
          typeof event?.value !== "string" ||
          !/^[a-z][a-z0-9._-]{1,79}$/.test(event.value)
        )
          context.report({ node: event ?? node, messageId: "name" });
        const fields = node.arguments[2];
        if (!fields) return;
        if (fields.type !== "ObjectExpression") {
          context.report({ node: fields, messageId: "sensitive" });
          return;
        }
        for (const prop of fields.properties) {
          const key = prop.key?.name ?? prop.key?.value;
          if (
            !allowed.has(key) ||
            prop.computed ||
            prop.value?.property?.name === "message"
          )
            context.report({ node: prop, messageId: "sensitive" });
        }
      },
    };
  },
};
