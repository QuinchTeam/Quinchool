import { z } from "zod";

export const JOB_SOURCES = ["LinkedIn", "JobStreet", "OnlineJobs.ph"] as const;
export const JOB_WORK_MODES = ["Remote", "Hybrid", "Onsite"] as const;
export const JOB_CLASSIFICATIONS = ["MATCH", "POTENTIAL", "REJECTED"] as const;

const criterionSchema = z.string().trim().min(1).max(80);
const criteriaSchema = z
  .array(criterionSchema)
  .max(30)
  .transform(uniqueStrings);

// Old saved filters and stale clients cannot narrow the boards or widen the date window.
export const storedJobScraperConfigSchema = z
  .object({
    roles: criteriaSchema,
    includedLevels: criteriaSchema,
    requiredTechnologies: criteriaSchema,
    excludedLevels: criteriaSchema,
    excludedTechnologies: criteriaSchema,
    philippinesWorkModes: z
      .array(z.enum(JOB_WORK_MODES))
      .transform(uniqueStrings),
  })
  .transform((preferences) => ({
    ...preferences,
    sources: [...JOB_SOURCES],
    timeRange: "LAST_7_DAYS" as const,
    customStartDate: null,
    customEndDate: null,
  }));

export const jobScraperConfigSchema = storedJobScraperConfigSchema;

export function manilaDay(now: Date) {
  return new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}

export const LEAD_COUNTRIES = ["Philippines", "PH", "PHL", "Unknown"];

export function jobWindow(now: Date) {
  const first = manilaDay(new Date(now.getTime() - 6 * 86_400_000));
  return {
    day: {
      gte: new Date(first + "T00:00:00Z"),
      lte: new Date(manilaDay(now) + "T00:00:00Z"),
    },
    time: { gte: new Date(first + "T00:00:00+08:00"), lte: now },
  };
}

export function recentJobs(now: Date) {
  const { day, time } = jobWindow(now);
  const unposted = { postedDate: null, postedAt: null };
  return {
    source: { in: [...JOB_SOURCES] },
    country: { in: LEAD_COUNTRIES },
    OR: [
      { postedDate: day, OR: [{ postedAt: null }, { postedAt: time }] },
      { postedDate: null, postedAt: time },
      { ...unposted, listingUpdatedDate: day },
      { ...unposted, listingUpdatedDate: null, listingCreatedDate: day },
      {
        ...unposted,
        listingUpdatedDate: null,
        listingCreatedDate: null,
        firstSeenAt: time,
      },
    ],
  };
}

export type JobScraperConfig = z.infer<typeof jobScraperConfigSchema>;

export const runnerProvider = z.enum(["codex", "claude", "agy"]);

const options = z.object({
  discovery: z
    .enum(["listing", "codex", "google", "automatic"])
    .default("listing"),
  searchText: z.string().trim().max(60_000).optional(),
  refresh: z.boolean().optional(),
  mode: z.enum(["rule-based", "llm-based", "agentic"]).default("rule-based"),
  fallback: z.boolean().default(false),
  deviceId: z.uuid().optional(),
  provider: runnerProvider.optional(),
  providers: z.array(runnerProvider).max(3).optional(),
  listings: z
    .array(
      z.object({
        url: z.url({ protocol: /^https$/ }).max(2048),
        content: z.string().trim().min(1).max(30_000),
      }),
    )
    .max(40)
    .default([]),
});

export const scanOptionsSchema = options.prefault({}).refine((input) => {
  if (input.discovery === "automatic")
    return (
      !!input.deviceId &&
      !!input.provider &&
      !!input.providers &&
      input.providers[0] === input.provider &&
      input.mode === "rule-based" &&
      !input.refresh &&
      !input.listings.length &&
      !input.searchText
    );
  if (input.providers) return false;
  if (input.refresh && input.discovery !== "codex") return false;
  if (input.discovery === "listing")
    return input.listings.length > 0 && !input.searchText;
  if (input.listings.length) return false;
  return input.discovery === "google" ? !!input.searchText : !input.searchText;
}, "Choose a search method or paste a listing.");

export type ScanOptions = z.output<typeof scanOptionsSchema>;

const dateCount = z.int().min(0).max(90).default(0);
const searchAttempt = z.object({
  provider: runnerProvider,
  phase: z.enum(["initial", "broaden", "details", "dates"]),
  outcome: z.enum([
    "success",
    "timeout",
    "deadline",
    "cli-error",
    "invalid-output",
    "no-search",
  ]),
  durationMs: z.int().nonnegative(),
  targetCount: z.int().min(0).max(8),
  searches: z.int().nonnegative(),
  returned: z.int().nonnegative(),
  accepted: z.int().min(0).max(30),
  duplicateCount: z.int().nonnegative(),
  postingLabelCount: dateCount,
  postedDateCount: dateCount,
  createdDateCount: dateCount,
  updatedDateCount: dateCount,
  anchoredAgeCount: dateCount,
  unanchoredAgeCount: dateCount,
  noRecognizableDateCount: dateCount,
  invalidDateCount: dateCount,
  offTargetIdCount: dateCount,
  skippedCount: z.int().nonnegative(),
});

export const boardSearchStats = z.object({
  source: z.enum(JOB_SOURCES),
  attempts: z.array(searchAttempt).max(11).default([]),
  searches: z.int().nonnegative(),
  returned: z.int().nonnegative(),
  accepted: z.int().min(0).max(30),
  failed: z.boolean(),
  failedProviders: z.array(runnerProvider).max(3).default([]),
  enriched: z.int().min(0).max(30).default(0),
  enrichmentFailed: z.boolean().default(false),
});

export type BoardSearchStats = z.output<typeof boardSearchStats>;

const exportHtml = z.string().min(1).max(180_000);
export const jobAlerts = z
  .array(
    z.union([
      exportHtml,
      z.object({
        html: exportHtml,
        pageUrl: z.url({ protocol: /^https$/ }).max(2048),
        capturedAt: z.iso.datetime({ offset: true }),
      }),
    ]),
  )
  .max(5);

export const scanRequestSchema = z.object({
  targets: z
    .array(
      z.object({
        source: z.enum(JOB_SOURCES),
        url: z.string(),
        title: z.string(),
      }),
    )
    .max(24)
    .optional(),
  alertHtml: jobAlerts.optional(),
  failedSources: z.array(z.enum(JOB_SOURCES)).max(3).optional(),
  timedOutSources: z.array(z.enum(JOB_SOURCES)).max(3).optional(),
  ...options.shape,
  listings: z
    .array(options.shape.listings.unwrap().element)
    .max(90)
    .default([]),
  config: z.object({
    sources: z
      .array(z.enum(JOB_SOURCES))
      .min(1)
      .max(JOB_SOURCES.length)
      .default([...JOB_SOURCES]),
  }),
  scanId: z.string().min(1).optional(),
  scannedAt: z.iso.datetime({ offset: true }).optional(),
});

export type ScanRequest = z.input<typeof scanRequestSchema>;

export interface ScannedJob {
  classification: (typeof JOB_CLASSIFICATIONS)[number];
  company: string;
  country: string;
  description: string;
  employmentType?: string | null;
  listingCreatedDate?: string | null;
  listingUpdatedDate?: string | null;
  level: string;
  location: string;
  matchedSkills: string[];
  postedAt: string | null;
  postedDate: string | null;
  postedText: string | null;
  reviewReasons: string[];
  source: (typeof JOB_SOURCES)[number];
  sourceJobId: string;
  summary: string;
  title: string;
  url: string;
  workMode: (typeof JOB_WORK_MODES)[number] | "Unclear";
}

export interface ExpiredPosting {
  source: ScannedJob["source"];
  url: string;
  postedDate: string;
  postedText: string | null;
}

export interface ScanResult {
  searchResults?: boolean;
  documentCount: number;
  jobs: ScannedJob[];
  expiredPostings?: ExpiredPosting[];
  scanId: string;
  scannedAt: string;
  sourceIssues: JobSourceIssue[];
}

export interface ScanFailure {
  message: string;
  status: number;
}

// Preserve the AI service's readable error and HTTP status for the client.
export function mapScanFailure(status: number, body: unknown): ScanFailure {
  const message =
    body &&
    typeof body === "object" &&
    typeof (body as { error?: unknown }).error === "string"
      ? (body as { error: string }).error
      : null;

  return {
    message:
      message ?? `The job scan failed. The AI service returned ${status}.`,
    status: status >= 400 && status <= 599 ? status : 502,
  };
}

function uniqueStrings<T extends string>(values: T[]): T[] {
  const seen = new Set<string>();

  return values.filter((value) => {
    const key = value.toLowerCase();

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Start with empty personal criteria; only boards and the date window have defaults.
export const DEFAULT_JOB_SCRAPER_CONFIG: JobScraperConfig = {
  roles: [],
  includedLevels: [],
  requiredTechnologies: [],
  excludedLevels: [],
  excludedTechnologies: [],
  sources: [...JOB_SOURCES],
  timeRange: "LAST_7_DAYS",
  customStartDate: null,
  customEndDate: null,
  philippinesWorkModes: [],
};

export const jobClassificationSchema = z.enum(JOB_CLASSIFICATIONS);

export const jobIdSchema = z.string().min(1).max(128);
export const scanIdSchema = z.uuid();

export const classificationUpdateSchema = z.object({
  classification: jobClassificationSchema,
});

export type ClassificationUpdate = z.infer<typeof classificationUpdateSchema>;

export interface SavedJob extends Omit<ScannedJob, "description" | "source"> {
  source: string;
  firstSeenAt: string;
  id: string;
  isManualClassification: boolean;
  isSearchResult: boolean;
  isNew: boolean;
  lastSeenAt: string;
}

export interface JobSourceIssue {
  message: string;
  source: (typeof JOB_SOURCES)[number];
}

export interface JobScraperState {
  classificationCounts: Record<SavedJob["classification"], number>;
  config: JobScraperConfig;
  jobs: SavedJob[];
  lastScannedAt: string | null;
  newJobCount: number;
  savedJobCount: number;
  scan: ScanStatus;
  sourceIssues: JobSourceIssue[];
}

export interface ScanStatus {
  id?: string | null;
  error: string | null;
  startedAt: string | null;
  status: "IDLE" | "RUNNING" | "FAILED";
  // SEARCHING, READING and ANALYZING come from apps/ai; SAVING is ours. Null before the first report.
  step: "SEARCHING" | "READING" | "ANALYZING" | "SAVING" | null;
  stepCount: number | null;
}

// Reassigning an expired search could spend the subscription allowance twice.
export function scanExpiry(
  scan: {
    scanDeadline: Date | null;
    scanLeaseUntil: Date | null;
    scanStep: string | null;
    scanLeaseId: string | null;
  },
  now: Date,
) {
  if (scan.scanDeadline && scan.scanDeadline <= now)
    return "The scan reached its ten-minute limit. Try again.";
  if (
    scan.scanStep === "SEARCHING" &&
    scan.scanLeaseId &&
    scan.scanLeaseUntil &&
    scan.scanLeaseUntil <= now
  )
    return "The connection between the paired computer and the server timed out. Check that both are online, then retry.";
  return null;
}

const listingPaths = {
  LinkedIn:
    /^https:\/\/(?:www\.|ph\.)?linkedin\.com\/jobs\/view\/(?:[\p{L}\p{N}_.%-]+-)?(\d+)\/?$/u,
  JobStreet: /^https:\/\/ph\.jobstreet\.com\/job\/(\d+)\/?$/,
  "OnlineJobs.ph":
    /^https:\/\/(?:www\.)?onlinejobs\.ph\/jobseekers\/job\/(?:[\p{L}\p{N}_.%-]+-)?(\d+)\/?$/u,
};

export function getSourceJobId(
  url: string,
  source: (typeof JOB_SOURCES)[number],
) {
  if (/%(?:2f|5c|00)/i.test(url)) return undefined;
  return listingPaths[source].exec(url)?.[1];
}
