import { moduleRole } from "../module-role.mjs";

const hookName = /^use[A-Z]/;
const requiredCalls = {
  queryOptions: ["queryOptions", "infiniteQueryOptions"],
  mutationOptions: ["mutationOptions"],
  store: ["create"],
  form: ["useForm"],
  context: ["useContext", "use"],
  param: ["useSearchParams"],
};
const results = {
  mutation: ["useMutation"],
  query: [
    "useQuery",
    "useInfiniteQuery",
    "useSuspenseQuery",
    "useSuspenseInfiniteQuery",
    "useQueries",
    "useSuspenseQueries",
  ],
};

// Reserve action verbs for mutations so reads and writes are distinguishable at the call site.
const action =
  /^use(?:Approve|Cancel|Confirm|Create|Delete|Dismiss|Enhance|Generate|Reorder|Rename|Request|Reset|Revoke|Save|Send|Sign|Start|Tailor|Update|Upload)[A-Z]/;

// Hook modules advertise their role in the filename and export named hooks with matching contracts.
export const hookFiles = {
  meta: {
    type: "problem",
    messages: {
      filename:
        "Use a kebab-case resource and the correct suffix for {{area}} files.",
      placement:
        "Keep standalone hooks in hooks/ and Zustand stores in store/.",
      export:
        "Export a named hook for this module. Keep plain options in files without use-.",
      name: "Use {{expected}} for this hook.",
      verb: "Name mutations use<Verb><Resource> and reads use<Resource>. Check the action verbs in hook-files.mjs.",
      forward: "Remove the forwarding hook. Call the existing hook directly.",
      result:
        "Return the native {{hook}} result directly. Move composition and presentation to the caller.",
      shape: "Return {{expected}} from this hook.",
      subscription:
        "A selector or workflow must call a hook. Use a plain function for deterministic logic.",
      kind: "This file must use {{expected}}. Check its suffix.",
    },
  },
  create(context) {
    const info = moduleRole(context.filename);
    if (!info) return {};
    const { layer, area, folder, role: kind, base } = info;
    const plain = kind === "queryOptions" || kind === "mutationOptions";
    const hook = area === "hooks" && !plain;
    const store = kind === "store";
    const required = requiredCalls[kind];
    const aliases = new Map();
    const calls = new Set();
    let count = 0;
    const invalid = !kind;
    function report(node, messageId, data) {
      context.report({ node, messageId, data });
    }
    function callName(node) {
      const callee = node?.callee;
      return (
        aliases.get(callee?.name) ?? callee?.name ?? callee?.property?.name
      );
    }
    function checkHook(node, id) {
      if (!hookName.test(id ?? "")) return;
      count++;
      if (!hook && !store) {
        if (!(layer === "shared" && area === "components" && folder === "ui"))
          report(node, "placement");
        return;
      }
      if (
        node.parent.type !== "ExportNamedDeclaration" &&
        node.parent.parent?.type !== "ExportNamedDeclaration"
      )
        report(node, "export");
      // Resource files can group several reads, writes or selectors. Single-purpose files match their exported hook.
      if (!["query", "mutation", "selector"].includes(kind)) {
        const resource = base
          .split("-")
          .map((part) => part[0].toUpperCase() + part.slice(1))
          .join("");
        const expected =
          "use" + resource + (store ? "Store" : kind === "form" ? "Form" : "");
        if (id !== expected) report(node, "name", { expected });
      }
      const body = node.body?.body;
      const result = body?.at(-1)?.argument;
      const target = callName(result);
      if (kind === "mutation" || kind === "query") {
        if (
          action.test(id) !== (kind === "mutation") ||
          /^use(?:Get|Fetch|Load|List)[A-Z]/.test(id) ||
          /(?:Query|Mutation)$/.test(id)
        )
          report(node, "verb");
        const allowed = results[kind];
        // Each read or write exposes its library result without custom status aliases.
        if (
          node.async ||
          !allowed.includes(target) ||
          body.some(
            (s) => s.type === "ReturnStatement" && s.argument !== result,
          )
        )
          report(node, "result", { hook: allowed[0] });
      } else if (
        body?.length === 1 &&
        hookName.test(target ?? "") &&
        result.arguments.every(
          (arg, i) =>
            arg.type === "Identifier" && arg.name === node.params[i]?.name,
        )
      ) {
        report(node, "forward");
      } else if (kind === "workflow" && result?.type !== "ObjectExpression") {
        report(node, "shape", {
          expected: "an object with named actions and state",
        });
      } else if (kind === "param") {
        const pair =
          result?.type === "TSAsExpression" ? result.expression : result;
        if (pair?.type !== "ArrayExpression" || pair.elements.length !== 2)
          report(node, "shape", { expected: "[value, setValue]" });
      } else if (
        kind === "form" &&
        (result?.type !== "ObjectExpression" ||
          !["form", "onSubmit"].every((key) =>
            result.properties.some((p) => p.key?.name === key),
          ))
      ) {
        report(node, "shape", { expected: "an object with form and onSubmit" });
      }
    }
    return {
      // Check folders as well as suffixes so moving a file cannot bypass its role.
      Program(node) {
        if (invalid) report(node, "filename", { area: area ?? layer });
      },
      ImportDeclaration(node) {
        for (const spec of node.specifiers)
          if (spec.imported) aliases.set(spec.local.name, spec.imported.name);
      },
      FunctionDeclaration(node) {
        if (!invalid) checkHook(node, node.id?.name);
      },
      VariableDeclarator(node) {
        if (invalid || !hookName.test(node.id?.name ?? "")) return;
        if (store) checkHook(node, node.id.name);
        else report(node, "export");
      },
      CallExpression(node) {
        const called = callName(node);
        calls.add(called);
        if ((plain || area === "api") && hookName.test(called ?? ""))
          report(node, "placement");
      },
      // Reject empty hooks and mislabeled factories even when the file has no prohibited imports.
      "Program:exit"(node) {
        if (invalid) return;
        if ((hook || store) && !count) report(node, "export");
        if (
          (kind === "selector" || kind === "workflow") &&
          count &&
          !Array.from(calls).some((name) => hookName.test(name))
        )
          report(node, "subscription");
        if (required && !required.some((item) => calls.has(item)))
          report(node, "kind", { expected: required.join(" or ") });
      },
    };
  },
};
