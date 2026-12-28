function field(object, name) {
  return object?.properties?.find((p) => p.key?.name === name)?.value;
}

function scoped(where) {
  return (
    where?.type === "CallExpression" &&
    ["activeLease", "activeSearch"].includes(where.callee.name) &&
    where.arguments.length === 3
  );
}

function leased(where) {
  if (scoped(where)) return true;
  return (
    where?.properties?.some(
      (p) => p.type === "SpreadElement" && scoped(p.argument),
    ) &&
    !where.properties.some(
      (p) =>
        p.key &&
        [
          "activeScanId",
          "scanLeaseId",
          "scanDeadline",
          "scanLeaseUntil",
          "userId",
          "scanStatus",
        ].includes(p.key.name),
    )
  );
}

function running(where) {
  return field(where, "scanStatus")?.value === "RUNNING";
}

function permitted(method, operation, where) {
  if (operation === "upsert")
    return (
      ["saveConfig", "upsertConfigRow"].includes(method) &&
      field(where, "userId")
    );
  if (
    operation === "updateManyAndReturn" &&
    running(where) &&
    field(where, "scanDeadline")
  ) {
    if (method === "claimHosted")
      return (
        field(where, "activeScanId") &&
        field(where, "scanLeaseId")?.value === null &&
        field(where, "scanPrepared")
      );
    if (method === "claim")
      return (
        field(where, "scanDeviceId") &&
        field(where, "userId") &&
        field(where, "activeScanId") &&
        field(where, "OR")
      );
  }
  if (operation !== "updateMany") return false;
  if (leased(where)) return true;
  if (method === "failScan" && where?.type === "ConditionalExpression")
    return (
      leased(where.consequent) &&
      field(where.alternate, "scanLeaseId")?.value === null &&
      running(where.alternate) &&
      field(where.alternate, "userId") &&
      field(where.alternate, "activeScanId")
    );
  if (!field(where, "userId")) return false;
  if (method === "startScan") return field(where, "OR");
  if (!running(where)) return false;
  if (method === "revoke") return field(where, "scanDeviceId");
  return (
    ["cancel", "currentConfig"].includes(method) && field(where, "activeScanId")
  );
}

// A stale queue delivery must never update a newer scan or a new runner's lease.
export const leases = {
  meta: {
    type: "problem",
    messages: {
      write:
        "Condition scan writes on activeLease or activeSearch. Use a guarded updateMany and check whether it claimed a row.",
      predicate:
        "Check owner, running scan, lease ID and both deadlines in activeLease. Bind runner searches to their device.",
    },
  },
  create(context) {
    return {
      FunctionDeclaration(node) {
        if (
          !context.filename
            .replaceAll("\\", "/")
            .includes("/modules/jobs-scraper/")
        )
          return;
        const value = node.body?.body.find(
          (statement) => statement.type === "ReturnStatement",
        )?.argument;
        if (
          node.id?.name === "activeLease" &&
          !(
            running(value) &&
            field(value, "userId") &&
            field(value, "activeScanId")?.name === "scanId" &&
            field(value, "scanLeaseId")?.name === "lease" &&
            field(field(value, "scanDeadline"), "gt") &&
            field(field(value, "scanLeaseUntil"), "gt")
          )
        )
          context.report({ node, messageId: "predicate" });
        if (
          node.id?.name === "activeSearch" &&
          !(
            leased(value) &&
            field(value, "scanDeviceId") &&
            field(value, "scanStep")?.value === "SEARCHING"
          )
        )
          context.report({ node, messageId: "predicate" });
      },
      CallExpression(node) {
        if (node.callee.object?.property?.name !== "jobScraperConfig") return;
        const operation =
          node.callee.property.name ?? node.callee.property.value;
        if (!/^(create|update|upsert|delete)/.test(operation)) return;
        let method = node.parent;
        while (method && method.type !== "MethodDefinition")
          method = method.parent;
        const where = field(node.arguments[0], "where");
        if (!permitted(method?.key.name, operation, where))
          context.report({ node, messageId: "write" });
      },
    };
  },
};
