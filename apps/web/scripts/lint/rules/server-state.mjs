import { moduleRole } from "../module-role.mjs";

const effects = new Set(["useEffect", "useLayoutEffect"]);
const factories = new Set(["queryOptions", "infiniteQueryOptions"]);
const queryHooks = new Set([
  "useQuery",
  "useSuspenseQuery",
  "useInfiniteQuery",
  "useSuspenseInfiniteQuery",
  "useQueries",
  "useSuspenseQueries",
  "usePrefetchQuery",
  "usePrefetchInfiniteQuery",
]);
const reads = new Set([
  ...queryHooks,
  "prefetchQuery",
  "prefetchInfiniteQuery",
  "fetchQuery",
  "fetchInfiniteQuery",
  "ensureQueryData",
  "ensureInfiniteQueryData",
]);
const authWrites = new Set([
  "signIn",
  "signUp",
  "signOut",
  "requestPasswordReset",
  "resetPassword",
  "updateUser",
]);
const cacheMethods = new Set(["getQueryData", "setQueryData", "getQueryState"]);

function isArray(node) {
  while (
    node?.type === "TSAsExpression" ||
    node?.type === "TSSatisfiesExpression"
  )
    node = node.expression;
  return node?.type === "ArrayExpression";
}

// Keep transport, query definitions, subscriptions and user-triggered writes in their owning modules.
export const serverState = {
  meta: {
    type: "problem",
    messages: {
      effect:
        "Move requests out of Effects. Use a feature query for reads or a mutation from the action that triggers the write.",
      hook: "Move {{name}} to {{target}}.",
      transport:
        "Keep HTTP calls in a feature api/*.api.ts module or the server loader.",
      auth: "Run Better Auth writes inside a mutation hook.",
      client: "Keep cache operations in query, mutation or workflow modules.",
      options:
        "Define the read once with queryOptions or infiniteQueryOptions. Reuse it for the hook and prefetching.",
      key: "Reuse the query's .queryKey or a shared key factory for cache operations.",
    },
  },
  create(context) {
    const info = moduleRole(context.filename);
    if (!info) return {};
    const { layer, area, role } = info;
    const mutation = role === "mutation";
    const transport =
      area === "api" ||
      (layer === "shared" && ["clients", "observability"].includes(area));
    const canRequest =
      transport ||
      ["queryOptions", "mutationOptions", "mutation", "server"].includes(role);
    const auth = new Set();
    const namespaces = new Set();
    const tanstack = new Set();
    const aliases = new Map();
    const requests = new Set(["fetch", "apiFetch"]);
    // Inspect imported identities so renamed imports and namespace access follow the same rules.
    function checkQuery(node, name) {
      let target;
      if (factories.has(name) && role !== "queryOptions")
        target = "<resource>.query.ts";
      if (name === "mutationOptions" && role !== "mutationOptions")
        target = "<resource>.mutation.ts";
      if (queryHooks.has(name) && role !== "query")
        target = "use-<resource>.query.ts";
      if (name === "useMutation" && !mutation)
        target = "use-<resource>.mutation.ts";
      if (
        (name === "useMutationState" || name === "useIsMutating") &&
        role !== "selector"
      )
        target = "use-<resource>.selector.ts";
      if (
        name === "useQueryClient" &&
        !["query", "mutation", "workflow"].includes(role)
      )
        context.report({ node, messageId: "client" });
      if (target)
        context.report({ node, messageId: "hook", data: { target, name } });
    }

    function callName(node) {
      const callee = node?.callee;
      if (!callee) return;
      return (
        callee.property?.name ??
        callee.property?.value ??
        aliases.get(callee.name) ??
        callee.name
      );
    }

    return {
      ImportDeclaration(node) {
        if (node.importKind === "type") return;
        const source = node.source.value;
        const query = source === "@tanstack/react-query";

        for (const spec of node.specifiers) {
          if (spec.importKind === "type") continue;
          const name = spec.imported?.name;
          if (query) {
            if (spec.type === "ImportNamespaceSpecifier")
              namespaces.add(spec.local.name);
            else tanstack.add(spec.local.name);
          }
          if (
            source.endsWith("/clients/auth") &&
            (authWrites.has(name) ||
              name === "authClient" ||
              spec.type === "ImportNamespaceSpecifier")
          )
            auth.add(spec.local.name);
          if (name && (query || source === "react" || name === "apiFetch"))
            aliases.set(spec.local.name, name);
          if (
            name === "apiFetch" ||
            /\/api(?:\/|$)/.test(source) ||
            /\.api$/.test(source)
          )
            requests.add(spec.local.name);
        }
      },
      CallExpression(node) {
        const name = callName(node);
        const callee = node.callee;
        const root =
          callee.object?.object?.name ?? callee.object?.name ?? callee.name;
        // Better Auth returns error objects. A mutation owns conversion to failure and cache cleanup.
        if (!mutation && auth.has(root))
          context.report({ node, messageId: "auth" });
        // Event handlers may call mutate or refetch, but cannot initiate transport directly.
        if (requests.has(name) || requests.has(root)) {
          const parents = context.sourceCode.getAncestors(node);
          if (parents.some((parent) => effects.has(callName(parent))))
            context.report({ node, messageId: "effect" });
          else if (
            !canRequest ||
            (!transport && (name === "fetch" || name === "apiFetch"))
          )
            context.report({ node, messageId: "transport" });
        }
        if (tanstack.has(callee.name) || namespaces.has(callee.object?.name))
          checkQuery(node, name);
        if (!tanstack.size && !namespaces.size) return;
        // Cache operations must reuse typed keys so a changed resource cannot leave stale views behind.
        if (cacheMethods.has(name) && isArray(node.arguments[0]))
          context.report({ node, messageId: "key" });
      },
      // Define request options once for reads, prefetching and cache updates.
      ObjectExpression(node) {
        if (!tanstack.size && !namespaces.size) return;
        const caller = callName(node.parent);
        if (factories.has(caller)) return;
        let literalKey = false;
        for (const prop of node.properties) {
          const key = prop.key?.name ?? prop.key?.value;
          if (key === "queryFn" || (key === "queryKey" && reads.has(caller)))
            return context.report({ node, messageId: "options" });
          if (key === "queryKey") literalKey = isArray(prop.value);
        }
        if (literalKey) context.report({ node, messageId: "key" });
      },
    };
  },
};
