import { existsSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const src = resolve(root, "src");
const scope =
  /\.(contract|controller|guard|module|repository|service|types|registry|tools|sections|pipe|interceptor|filter|decorator|middleware|mapper|policy)$/;
const segment = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const rootFiles = new Set([
  "app.controller.ts",
  "app.module.ts",
  "bootstrap.ts",
  "main.ts",
]);
const forbiddenClient =
  /^(?:@aws-sdk\/|@prisma\/|openai(?:\/|$)|@anthropic-ai\/|@ai-sdk\/|ai$|axios$|undici$|node:(?:http|https|net)$|cheerio$|puppeteer$|playwright$)/;

// Resolve paths before checking ownership so nested imports follow the same rules as direct ones.
export const boundaries = {
  meta: {
    type: "problem",
    messages: {
      structure:
        "Use src/modules/<feature>/<name>.<scope>.ts, core or shared. Keep feature names in kebab-case.",
      test: "Mirror the source path under test/ and use <name>.<scope>.test.ts.",
      layer:
        "Keep core and shared independent of features. Compose features in AppModule.",
      owner:
        "Use another feature's root module, service or contract. Keep its repositories and internals private.",
      direction:
        "Keep controllers on services, services on repositories and repositories on contracts. Move the dependency to its owner.",
      database:
        "Inject PrismaService only in a repository. Never create a feature Prisma client or use unsafe raw queries.",
      client:
        "Use shared/clients for outbound I/O. Delegate inference and scraping to AI.",
      contract:
        "Keep contracts and types free of framework, configuration and I/O dependencies.",
      outside:
        "Use the API's own source or a workspace package. Do not reach into other apps or tests.",
    },
  },
  create(context) {
    const file = resolve(context.filename);
    const parts = relative(src, file).split(sep);
    const [layer, owner, ...rest] = parts;
    const name = parts.at(-1);
    const role = name.split(".").at(-2);
    const feature = layer === "modules";
    const pure = role === "contract" || role === "types";
    const seed =
      layer === "core" && owner === "database" && rest[0] === "seeds";
    const report = (node, messageId) => context.report({ node, messageId });

    if (file.startsWith(resolve(root, "test") + sep)) {
      return {
        Program(node) {
          const path = relative(resolve(root, "test"), file);
          if (
            !path.endsWith(".test.ts") ||
            !existsSync(resolve(src, path.replace(/\.test\.ts$/, ".ts")))
          )
            report(node, "test");
        },
      };
    }
    if (layer === ".." || layer === "generated") return {};

    function check(node) {
      const source = node.source?.value ?? node.arguments?.[0]?.value;
      if (typeof source !== "string") {
        if (
          feature &&
          ["ImportExpression", "CallExpression"].includes(node.type)
        )
          report(node, "outside");
        return;
      }
      if (
        feature &&
        source.startsWith("@nestjs/") &&
        node.specifiers?.some((s) =>
          ["forwardRef", "ModuleRef", "NestFactory"].includes(s.imported?.name),
        )
      )
        return report(node, "layer");
      if (
        (feature || (layer === "shared" && owner !== "clients")) &&
        forbiddenClient.test(source)
      )
        return report(node, "client");
      if (
        pure &&
        /^(?:@nestjs\/|express$|node:|better-auth|@quinchool\/observability\/server)/.test(
          source,
        )
      )
        return report(node, "contract");
      const technologyCatalog =
        source === "@quinchool/job-technologies" &&
        feature &&
        owner === "jobs-scraper" &&
        role === "contract";
      if (
        source.startsWith("@quinchool/") &&
        !technologyCatalog &&
        source !== "@quinchool/observability" &&
        !source.startsWith("@quinchool/observability/")
      )
        return report(node, "outside");
      if (
        !source.startsWith(".") &&
        !source.startsWith("@/") &&
        !source.startsWith("/")
      )
        return;
      const target = source.startsWith("@/")
        ? resolve(src, source.slice(2))
        : resolve(dirname(file), source);
      const [folder, other, ...path] = relative(src, target).split(sep);
      const dependency = path.at(-1)?.replace(/\.[cm]?[jt]s$/, "");
      const targetRole = dependency?.split(".").at(-1);
      if (folder === "..") return report(node, "outside");
      if (folder === "modules" && !feature && !seed && name !== "app.module.ts")
        return report(node, "layer");
      if (!feature) return;
      if (
        pure &&
        (folder !== "modules" || !["types", "contract"].includes(targetRole))
      )
        return report(node, "contract");
      if (
        (folder === "core" && other === "database" && role !== "repository") ||
        (folder === "generated" &&
          (role === "controller" ||
            !node.specifiers?.length ||
            node.specifiers.some((s) => s.imported?.name !== "Prisma")))
      )
        return report(node, "database");
      if (
        folder === "shared" &&
        other === "clients" &&
        (role === "repository" || role === "controller")
      )
        return report(node, "client");
      if (folder !== "modules") return;
      if (
        owner !== other &&
        (path.length !== 1 ||
          !["module", "service", "contract", "types"].includes(targetRole) ||
          dependency !== other + "." + targetRole)
      )
        return report(node, "owner");
      if (
        (role !== "module" && ["controller", "module"].includes(targetRole)) ||
        (role === "repository" &&
          !["repository", "contract", "types", "mapper"].includes(
            targetRole,
          )) ||
        (role === "controller" && targetRole === "repository")
      )
        return report(node, "direction");
    }

    return {
      Program(node) {
        if (feature) {
          if (
            !rest.length ||
            !segment.test(owner) ||
            !segment.test(name.split(".")[0]) ||
            name.split(".").length !== 3 ||
            !name.endsWith(".ts") ||
            !scope.test(name.slice(0, -3)) ||
            (role === "module" && name !== owner + ".module.ts")
          )
            report(node, "structure");
        } else if (!["core", "shared"].includes(layer) && !rootFiles.has(name))
          report(node, "structure");
      },
      ImportDeclaration: check,
      ImportExpression: check,
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
      CallExpression(node) {
        if (node.callee.name === "require") check(node);
        if (
          ["$queryRawUnsafe", "$executeRawUnsafe"].includes(
            node.callee.property?.name,
          )
        )
          report(node, "database");
        if (
          (feature || (layer === "shared" && owner !== "clients")) &&
          (node.callee.name === "fetch" ||
            node.callee.property?.name === "fetch")
        )
          report(node, "client");
      },
    };
  },
};
