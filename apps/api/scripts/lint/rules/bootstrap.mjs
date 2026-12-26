import { basename } from "node:path";

const required = [
  ["AUTH", "createAuth", "useFactory"],
  ["APP_GUARD", "SessionGuard", "useClass"],
  ["APP_GUARD", "RateLimitGuard", "useExisting"],
  ["APP_PIPE", "validationPipe", "useValue"],
  ["APP_FILTER", "ApiExceptionFilter", "useClass"],
  ["APP_INTERCEPTOR", "ResponseInterceptor", "useClass"],
];
function field(object, key) {
  return object?.properties?.find((p) => p.key?.name === key)?.value;
}

// A missing global guard or reordered body parser affects every route, including raw Better Auth requests.
export const bootstrap = {
  meta: {
    type: "problem",
    messages: {
      providers:
        "Register {{provider}} globally in AppModule. Authenticate before applying user quotas.",
      worker:
        "Pass Worker bindings to bootstrap(env), bind env.SCANS and instrument the API Worker.",
      middleware:
        "Install security headers, CSRF, credentialed CORS and limits before Better Auth, then parse bounded JSON.",
    },
  },
  create(context) {
    const filename = basename(context.filename);
    if (!["bootstrap.ts", "app.module.ts", "worker.mjs"].includes(filename))
      return {};
    return {
      Program(node) {
        const declarations = node.body.map((item) => item.declaration ?? item);
        if (filename === "worker.mjs") {
          const start = declarations
            .flatMap((d) => d.declarations ?? [])
            .find((d) => d.id.name === "app")?.init;
          const queue = declarations.some(
            ({ expression: call }) =>
              call?.callee?.name === "bindScanQueue" &&
              call.arguments[0]?.object?.name === "env" &&
              call.arguments[0]?.property?.name === "SCANS",
          );
          const instrumented = node.body.some(
            (d) =>
              d.type === "ExportDefaultDeclaration" &&
              d.declaration.callee?.name === "instrumentWorker" &&
              d.declaration.arguments[0]?.value === "api",
          );
          if (
            start?.callee?.name !== "bootstrap" ||
            start.arguments[0]?.name !== "env" ||
            !queue ||
            !instrumented
          )
            context.report({ node, messageId: "worker" });
          return;
        }
        if (filename === "app.module.ts") {
          const app = declarations.find((d) => d.id?.name === "AppModule");
          const metadata = app?.decorators?.find(
            (d) => d.expression.callee?.name === "Module",
          )?.expression.arguments[0];
          const providers = field(metadata, "providers")?.elements ?? [];
          let session = -1;
          for (const [token, provider, kind] of required) {
            const index = providers.findIndex(
              (p) =>
                field(p, "provide")?.name === token &&
                field(p, kind)?.name === provider &&
                (token !== "AUTH" ||
                  field(p, "inject")?.elements?.[0]?.name === "PrismaService"),
            );
            if (provider === "SessionGuard") session = index;
            if (
              index < 0 ||
              (provider === "RateLimitGuard" &&
                (index < session ||
                  !providers.some((p) => p?.name === provider)))
            )
              context.report({
                node: metadata ?? node,
                messageId: "providers",
                data: { provider },
              });
          }
          return;
        }
        const app = declarations.find((d) => d.id?.name === "bootstrap");
        const factory = app?.body?.body
          .flatMap((s) => s.declarations ?? [])
          .find((d) => d.id.name === "app")?.init?.argument;
        const bound = app?.body?.body.some((s) => {
          const call = s.consequent?.expression;
          return (
            s.test?.name === "bindings" &&
            call?.callee?.object?.name === "limits" &&
            call.callee.property?.name === "bind" &&
            call.arguments[0]?.name === "bindings"
          );
        });
        const calls = (app?.body?.body ?? [])
          .map((s) => s.expression?.argument ?? s.expression)
          .filter(
            (e) =>
              e?.type === "CallExpression" && e.callee.object?.name === "app",
          );
        const order = [
          calls.findIndex(
            (c) => c.callee.property.name === "useSecurityHeaders",
          ),
          calls.findIndex(
            (c) =>
              c.callee.property.name === "enableCsrfProtection" &&
              !field(c.arguments[0], "exclude") &&
              field(c.arguments[0], "trustedOrigins")?.elements?.length === 1 &&
              field(c.arguments[0], "trustedOrigins").elements[0].property
                ?.name === "WEB_ORIGIN",
          ),
          calls.findIndex(
            (c) =>
              c.callee.property.name === "enableCors" &&
              field(c.arguments[0], "origin")?.property?.name ===
                "WEB_ORIGIN" &&
              field(c.arguments[0], "credentials")?.value === true,
          ),
          calls.findIndex(
            (c) =>
              c.callee.property.name === "use" &&
              c.arguments[0]?.object?.name === "limits" &&
              c.arguments[0]?.property?.name === "middleware",
          ),
          calls.findIndex(
            (c) =>
              c.arguments[0]?.value === "/api/auth" &&
              c.arguments[1]?.object?.name === "limits" &&
              c.arguments[1]?.property?.name === "auth" &&
              c.arguments[2]?.callee?.name === "toNodeHandler" &&
              c.arguments[2].arguments[0]?.callee?.name === "boundedAuth",
          ),
          calls.findIndex(
            (c) =>
              c.callee.property.name === "use" &&
              c.arguments[0]?.name === "requestFormat",
          ),
          calls.findIndex(
            (c) =>
              c.arguments[0]?.callee?.name === "json" &&
              field(c.arguments[0].arguments[0], "limit")?.value === "5mb",
          ),
          calls.findIndex((c) => c.callee.property.name === "listen"),
        ];
        if (
          !bound ||
          factory?.callee?.object?.name !== "NestFactory" ||
          field(factory?.arguments?.[1], "bodyParser")?.value !== false ||
          order.some(
            (index, i) => index < 0 || (i > 0 && index <= order[i - 1]),
          )
        )
          context.report({ node: app ?? node, messageId: "middleware" });
      },
    };
  },
};
