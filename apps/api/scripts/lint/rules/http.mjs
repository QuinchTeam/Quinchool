const methods = new Set([
  "Get",
  "Post",
  "Patch",
  "Put",
  "Delete",
  "Head",
  "Options",
  "All",
]);
const publicRoutes = new Set([
  "Get health",
  "Get profile/avatars/:userId/:fileName",
  "Post observability/web-public",
  "Post jobs-scraper/runners",
]);
const runnerRoutes = new Set([
  "Post jobs-scraper/runners/leases",
  "Patch jobs-scraper/runners/leases/:id",
  "Post jobs-scraper/runners/leases/:id/discovery",
  "Post jobs-scraper/runners/leases/:id/results",
]);
const quotas = new Map([
  ["Post jobs-scraper/runners", "AUTH_LIMIT"],
  ["Post jobs-scraper/runners/pairings", "AUTH_LIMIT"],
  ["Post observability/web", "TELEMETRY_LIMIT"],
  ["Post observability/web-errors", "TELEMETRY_LIMIT"],
  ["Post observability/web-public", "PUBLIC_TELEMETRY_LIMIT"],
  ["Post jobs-scraper/scans", "SCAN_LIMIT"],
  ["Post chatbot/messages", "AI_LIMIT"],
  ["Post chatbot/action-confirmations", "AI_LIMIT"],
  ["Post build-resume/tailored-resumes", "AI_LIMIT"],
  ["Post text-generation/generations", "AI_LIMIT"],
  ["Post text-generation/prompt-enhancements", "AI_LIMIT"],
]);

// A route can opt out of cookie auth only through a reviewed method and credential flow.
export const http = {
  meta: {
    type: "problem",
    messages: {
      file: "Declare Nest controllers only in *.controller.ts.",
      route:
        "Use a literal, kebab-case resource path and the HTTP method for the operation.",
      auth: "Sessions are global. Only reviewed public routes can use @Public(). Runner leases need @RunnerAuth() and @Device().",
      quota:
        'Use @Quota("{{policy}}") on this route so callbacks cannot spend unbounded quota.',
      input:
        "Give @Body, @Param and @Query a schema imported from a feature contract and a typed parameter.",
      body: "GET and DELETE take no body. Use a validated path or query.",
      raw: "Use validated Nest parameters and the response interceptor. Only the avatar stream writes the raw response.",
      accepted: "Scan creation must return 202 after persisting the scan.",
    },
  },
  create(context) {
    const names = new Map();
    const schemas = new Set();
    const report = (node, messageId, data) =>
      context.report({ node, messageId, data });
    function name(call) {
      const callee = call.callee?.property?.name ?? call.callee?.name;
      return names.get(callee) ?? callee;
    }
    function decorators(node) {
      return (node.decorators ?? [])
        .map((d) => d.expression)
        .filter((d) => d.type === "CallExpression");
    }
    function path(call) {
      return call.arguments.length ? call.arguments[0].value : "";
    }
    function checkMethod(method, prefix) {
      const calls = decorators(method);
      const route = calls.find((call) => methods.has(name(call)));
      if (!route) return;
      const verb = name(route);
      const suffix = path(route);
      const resource = [prefix, suffix].filter(Boolean).join("/");
      const key = verb + " " + resource;
      if (
        typeof prefix !== "string" ||
        typeof suffix !== "string" ||
        verb === "All" ||
        resource
          .split("/")
          .some(
            (p) =>
              !/^(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)*|:[a-z][a-zA-Z0-9]*)$/.test(
                p,
              ) || /^(?:get|create|update|delete|fetch|list|remove)-/.test(p),
          )
      )
        report(route, "route");
      const has = (label) => calls.some((call) => name(call) === label);
      const params = method.value.params.flatMap(decorators);
      const parameter = (label) => params.some((call) => name(call) === label);
      if (
        has("Public") !== publicRoutes.has(key) ||
        has("RunnerAuth") !== runnerRoutes.has(key) ||
        has("RunnerAuth") !== parameter("Device") ||
        ((has("Public") || has("RunnerAuth")) && parameter("UserId")) ||
        calls.filter((call) => methods.has(name(call))).length !== 1
      )
        report(route, "auth");
      const policy = quotas.get(key);
      const quota = calls.find((call) => name(call) === "Quota");
      if (
        (policy && (!quota || path(quota) !== policy)) ||
        (quota && ![...quotas.values()].includes(path(quota))) ||
        calls.filter((call) => name(call) === "Quota").length > 1
      )
        report(route, "quota", { policy: policy ?? "AI_LIMIT" });
      if (
        key === "Post jobs-scraper/scans" &&
        !calls.some((call) => name(call) === "HttpCode" && path(call) === 202)
      )
        report(route, "accepted");
      for (const param of method.value.params) {
        for (const call of decorators(param)) {
          const kind = name(call);
          if (
            ["Req", "Request"].includes(kind) ||
            (["Res", "Response"].includes(kind) &&
              key !== "Get profile/avatars/:userId/:fileName") ||
            (kind === "Headers" && !["origin"].includes(path(call)))
          )
            report(call, "raw");
          if (!["Body", "Query", "Param"].includes(kind)) continue;
          if (kind === "Body" && ["Get", "Delete", "Head"].includes(verb))
            report(call, "body");
          const schema = call.arguments
            .at(-1)
            ?.properties?.find((p) => p.key?.name === "schema");
          if (
            !schemas.has(schema?.value.name) ||
            !param.typeAnnotation ||
            ["TSAnyKeyword", "TSUnknownKeyword"].includes(
              param.typeAnnotation.typeAnnotation.type,
            )
          )
            report(call, "input");
        }
      }
    }
    return {
      ImportDeclaration(node) {
        for (const specifier of node.specifiers) {
          if (specifier.imported)
            names.set(specifier.local.name, specifier.imported.name);
          if (
            /\.contract(?:\.[jt]s)?$/.test(node.source.value) &&
            node.importKind !== "type" &&
            specifier.importKind !== "type"
          )
            schemas.add(specifier.local.name);
        }
      },
      CallExpression(node) {
        if (
          !["Public", "RunnerAuth"].includes(name(node)) ||
          node.parent?.type === "Decorator"
        )
          return;
        if (
          context.filename.endsWith("runner.guard.ts") &&
          name(node) === "Public" &&
          node.parent?.callee?.name === "applyDecorators" &&
          node.parent.arguments.some(
            (arg) =>
              arg.callee?.name === "UseGuards" &&
              arg.arguments[0]?.name === "RunnerGuard",
          )
        )
          return;
        report(node, "auth");
      },
      ClassDeclaration(node) {
        const calls = decorators(node);
        const controller = calls.find((call) => name(call) === "Controller");
        if (!controller) return;
        if (!context.filename.endsWith(".controller.ts"))
          report(controller, "file");
        if (
          calls.some((call) =>
            ["Public", "RunnerAuth", "Quota"].includes(name(call)),
          )
        )
          report(controller, "auth");
        for (const member of node.body.body) {
          if (member.type === "MethodDefinition")
            checkMethod(member, path(controller));
        }
      },
    };
  },
};
