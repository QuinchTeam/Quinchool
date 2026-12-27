import { z } from "zod";
import {
  boardSearchStats,
  jobAlerts,
  JOB_SOURCES,
  runnerProvider,
} from "./jobs-scraper.contract";

export const RUNNER_DOCUMENT_LIMIT = 40;
const traceparent = z
  .string()
  .regex(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/)
  .optional();
const document = z.object({
  content: z.string().min(1).max(60_000),
  source: z.enum(JOB_SOURCES),
  url: z.url({ protocol: /^https$/ }),
});
export const preparedListings = z.object({
  documents: z.array(document).max(90),
  sourceIssues: z.array(
    z.object({ source: z.enum(JOB_SOURCES), message: z.string() }),
  ),
});
export const preparedTask = z.union([
  z.object({ kind: z.literal("web-search"), traceparent }),
  preparedListings.extend({
    documents: z.array(document).max(RUNNER_DOCUMENT_LIMIT),
    traceparent,
  }),
]);

export const runnerIdSchema = z.uuid();
export const poll = z.object({
  providers: z.array(runnerProvider).min(1).max(3),
  webSearch: z.boolean().default(false),
});
const alertStats = z.object({
  inputCount: z.int().nonnegative(),
  snapshotCount: z.int().min(0).max(5),
  invalidSnapshotCount: z.int().nonnegative(),
  staleFileCount: z.int().nonnegative(),
  overLimitCount: z.int().nonnegative().default(0),
  oversizeCount: z.int().nonnegative(),
  failedCount: z.int().nonnegative(),
});
export type AlertStats = z.output<typeof alertStats>;
export const discovery = z.object({
  alertStats: alertStats.optional(),
  alertHtml: jobAlerts.default([]),
  stats: z.array(boardSearchStats).max(3).default([]),
  lease: z.uuid(),
  listings: z
    .array(
      z.object({
        url: z.url({ protocol: /^https$/ }).max(2048),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .max(90)
    .nullable(),
});
const proof = z.string().regex(/^[0-9a-f]{64}$/);
export const approval = z.object({ challenge: proof });
export const pairing = poll.extend({
  verifier: proof,
  name: z.string().trim().min(1).max(80),
});
export const progress = z.object({
  lease: z.uuid(),
  completed: z.int().min(0).max(RUNNER_DOCUMENT_LIMIT),
});
export const submission = z.object({
  lease: z.uuid(),
  evidence: z
    .array(z.record(z.string(), z.string().max(300)))
    .max(RUNNER_DOCUMENT_LIMIT),
});

export type RunnerDevice = { id: string; userId: string; providers: string[] };
