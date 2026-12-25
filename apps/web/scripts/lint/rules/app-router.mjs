import { basename, extname } from "node:path";

const specialFiles = new Set([
  "page",
  "layout",
  "template",
  "loading",
  "error",
  "global-error",
  "not-found",
  "global-not-found",
  "forbidden",
  "unauthorized",
  "default",
  "route",
  "robots",
  "sitemap",
  "manifest",
  "icon",
  "apple-icon",
  "opengraph-image",
  "twitter-image",
]);

// Reserve the route tree for Next.js entry points and keep data handlers in the API.
export const appRouter = {
  meta: {
    type: "problem",
    messages: {
      placement:
        "Reserve src/app for Next.js special files. Move other modules to a feature or shared.",
      route: "Keep HTTP handlers in apps/api.",
      client:
        "Keep this file a Server Component. Move interactions into child components.",
      boundary:
        "Next.js error boundaries require a top-level 'use client' directive.",
    },
  },
  create(context) {
    const name = basename(context.filename, extname(context.filename));

    return {
      Program(node) {
        if (!specialFiles.has(name))
          return context.report({ node, messageId: "placement" });
        if (name === "route")
          return context.report({ node, messageId: "route" });
        // Only error boundaries need a client directive in the route tree.
        const boundary = name === "error" || name === "global-error";
        const client = node.body.find(
          (item) => item.directive === "use client",
        );
        if (boundary && !client)
          context.report({ node, messageId: "boundary" });
        if (!boundary && client)
          context.report({ node: client, messageId: "client" });
      },
    };
  },
};
