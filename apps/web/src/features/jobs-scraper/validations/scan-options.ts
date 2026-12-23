import { z } from "zod";

export const modes = {
  "rule-based": "Rules only",
  "llm-based": "Workers AI",
  agentic: "Local agent",
};

export const scanOptions = z
  .object({
    mode: z.enum(["rule-based", "llm-based", "agentic"]),
    fallback: z.boolean(),
    runner: z.string(),
    url: z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(2048)]),
    content: z.string().trim().max(30_000),
  })
  .superRefine((input, ctx) => {
    if (input.mode === "agentic" && !input.runner) {
      ctx.addIssue({
        code: "custom",
        path: ["runner"],
        message: "Choose an online runner.",
      });
    }
    if (Boolean(input.url) !== Boolean(input.content)) {
      ctx.addIssue({
        code: "custom",
        path: [input.url ? "content" : "url"],
        message: "Include both the original listing URL and its text.",
      });
    }
  });

export type ScanOptions = z.infer<typeof scanOptions>;
