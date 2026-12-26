import { globSync, readFileSync, readdirSync } from "node:fs";
import { posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import contract from "../../../../packages/observability/contract.json" with { type: "json" };

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(resolve(root, file), "utf8");
const parse = (file) =>
  ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest);
const issues = [];
const report = (file, message) =>
  issues.push("apps/api/" + file + ":1: " + message);

function decorator(node, name) {
  return ts
    .getDecorators(node)
    ?.map((d) => d.expression)
    .find((call) => call.expression?.text === name);
}

function members(metadata, field) {
  const list = metadata?.properties?.find(
    (prop) => prop.name?.text === field,
  )?.initializer;
  return list?.elements?.map((item) => item.text) ?? [];
}

function checkBindings() {
  const file = "src/core/http/rate-limit.guard.ts";
  const limits =
    parse(file)
      .statements.flatMap((node) => node.declarationList?.declarations ?? [])
      .find((node) => node.name.text === "limits")?.initializer?.properties ??
    [];
  const settings = ts.parseConfigFileTextToJson(
    "wrangler.jsonc",
    read("wrangler.jsonc"),
  );
  const bindings = settings.config?.ratelimits ?? [];
  if (
    settings.error ||
    !limits.length ||
    bindings.length !== limits.length ||
    new Set(bindings.map((b) => b.namespace_id)).size !== bindings.length
  ) {
    report(
      "wrangler.jsonc",
      "Give every local rate limit a distinct Cloudflare binding and namespace.",
    );
  }
  for (const property of limits) {
    const name = property.name?.text;
    const binding = bindings.find((b) => b.name === name);
    const limit = Number(property.initializer?.text);
    if (
      !binding?.namespace_id ||
      !Number.isSafeInteger(limit) ||
      limit <= 0 ||
      binding.simple?.limit !== limit ||
      binding.simple?.period !== 60
    ) {
      report(
        "wrangler.jsonc",
        "Match the per-minute limit for " + name + " in " + file + ".",
      );
    }
  }
}

const paths = new Set();
function checkCalls(node, file) {
  if (
    ts.isCallExpression(node) &&
    ["callAiService", "streamAiService"].includes(node.expression.text)
  ) {
    const endpoint = node.arguments[0];
    if (
      !endpoint ||
      !ts.isStringLiteral(endpoint) ||
      !Object.hasOwn(contract.aiOperations, endpoint.text)
    ) {
      report(
        file,
        "Use a literal AI endpoint registered in packages/observability/contract.json.",
      );
    } else paths.add(endpoint.text);
  }
  ts.forEachChild(node, (child) => checkCalls(child, file));
}

function moduleClass(tree) {
  return tree.statements.find(
    (node) => ts.isClassDeclaration(node) && decorator(node, "Module"),
  );
}

function checkFeature(feature, mounted) {
  const folder = "src/modules/" + feature;
  const file = folder + "/" + feature + ".module.ts";
  const files = globSync(folder + "/**/*.ts", { cwd: root })
    .map((path) => path.replaceAll("\\", "/"))
    .sort();
  const module = files.includes(file) && moduleClass(parse(file));
  if (!module?.name) {
    report(file, "Declare the feature's Nest module here.");
    return;
  }
  const name = module.name?.text;
  const metadata = decorator(module, "Module").arguments[0];
  if (
    mounted.filter((entry) => entry === name).length !== 1 ||
    decorator(module, "Global")
  )
    report(
      file,
      "Import " +
        name +
        " once in AppModule. Feature modules must have explicit dependencies.",
    );
  const services = new Set();
  const uses = [];
  for (const source of files) {
    const tree = parse(source);
    checkCalls(tree, source);
    const roles = {
      controller: "Controller",
      service: "Injectable",
      repository: "Injectable",
      guard: "Injectable",
    };
    const role = roles[source.split(".").at(-2)];
    const classes = tree.statements.filter(ts.isClassDeclaration);
    if (role && !classes.some((node) => decorator(node, role)))
      report(source, "Declare @" + role + "() on the owning class.");
    for (const node of classes) {
      const key = decorator(node, "Controller")
        ? "controllers"
        : decorator(node, "Injectable")
          ? "providers"
          : null;
      if (!key) continue;
      const token = node.name?.text;
      if (
        !token ||
        members(metadata, key).filter((entry) => entry === token).length !== 1
      )
        report(file, "Register " + token + " once in " + key + ".");
      if (source === folder + "/" + feature + ".service.ts")
        services.add(token);
    }
    for (const statement of tree.statements.filter(ts.isImportDeclaration)) {
      const path = statement.moduleSpecifier.text;
      if (
        !path.startsWith("../") ||
        !path.endsWith(".service") ||
        statement.importClause?.isTypeOnly
      )
        continue;
      const [layer, area, target] = posix
        .join(posix.dirname(source), path)
        .split("/");
      if (layer !== "src" || area !== "modules" || target === feature) continue;
      for (const item of statement.importClause?.namedBindings?.elements ??
        []) {
        if (!item.isTypeOnly)
          uses.push({
            source,
            target,
            service: (item.propertyName ?? item.name).text,
          });
      }
    }
  }
  const exposed = members(metadata, "exports");
  if (exposed.some((token) => !services.has(token)))
    report(file, "Export only the feature's public service.");
  return { file, name, imports: members(metadata, "imports"), exposed, uses };
}

function checkModules() {
  const app = moduleClass(parse("src/app.module.ts"));
  const mounted = members(
    app && decorator(app, "Module").arguments[0],
    "imports",
  );
  const features = new Map();
  for (const entry of readdirSync(resolve(root, "src/modules"), {
    withFileTypes: true,
  })) {
    if (!entry.isDirectory()) continue;
    const feature = checkFeature(entry.name, mounted);
    if (feature) features.set(entry.name, feature);
  }
  const modules = new Map(
    [...features.values()].map((value) => [value.name, value]),
  );
  const checked = new Set();
  function visit(module, path) {
    if (path.includes(module.name)) {
      report(
        module.file,
        "Break the module cycle " + [...path, module.name].join(" -> ") + ".",
      );
      return;
    }
    if (checked.has(module.name)) return;
    checked.add(module.name);
    for (const name of module.imports) {
      if (modules.has(name)) visit(modules.get(name), [...path, module.name]);
    }
  }
  for (const feature of features.values()) {
    visit(feature, []);
    for (const { source, target, service } of feature.uses) {
      const owner = features.get(target);
      if (
        !owner ||
        !feature.imports.includes(owner.name) ||
        !owner.exposed.includes(service)
      )
        report(
          source,
          "Import the owning Nest module and use its exported service for " +
            service +
            ".",
        );
    }
  }
}

checkBindings();
checkModules();
for (const path of Object.keys(contract.aiOperations)) {
  if (!paths.has(path))
    report(
      "src/shared/clients/ai/ai-client.ts",
      "No API client calls registered endpoint " + path + ".",
    );
}
if (issues.length) {
  console.error(issues.sort().join("\n"));
  process.exitCode = 1;
}
