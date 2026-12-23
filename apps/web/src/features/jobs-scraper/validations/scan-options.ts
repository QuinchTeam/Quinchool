import { z } from "zod";

export const discoveryMethods = {
  codex: "Automatic · Codex search",
  refresh: "Refresh saved details",
  google: "Import Google results",
  listing: "Paste one listing",
};

export const modes = {
  "rule-based": "Rules only",
  "llm-based": "Workers AI",
  agentic: "Local agent",
};

export const scanOptions = z
  .object({
    discovery: z.enum(["codex", "refresh", "google", "listing"]),
    searchText: z.string(),
    mode: z.enum(["rule-based", "llm-based", "agentic"]),
    fallback: z.boolean(),
    runner: z.string(),
    url: z.string().trim(),
    content: z.string().trim().max(30_000),
  })
  .superRefine((input, ctx) => {
    if (
      (input.mode === "agentic" ||
        input.discovery === "codex" ||
        input.discovery === "refresh") &&
      !input.runner
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["runner"],
        message: "Choose an online runner.",
      });
    }
    if (
      input.discovery === "google" &&
      (!/https:\/\//i.test(input.searchText) || input.searchText.length > 60000)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["searchText"],
        message:
          "Include complete HTTPS job links with the copied text. Use up to 60,000 characters.",
      });
    }
    if (
      input.discovery === "listing" &&
      (!input.content ||
        !z
          .url({ protocol: /^https$/ })
          .max(2048)
          .safeParse(input.url).success)
    ) {
      ctx.addIssue({
        code: "custom",
        path: [input.url && !input.content ? "content" : "url"],
        message: "Include both the original listing URL and its text.",
      });
    }
  });

export type ScanOptions = z.infer<typeof scanOptions>;
