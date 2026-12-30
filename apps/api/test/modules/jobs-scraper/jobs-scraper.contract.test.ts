import * as assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_JOB_SCRAPER_CONFIG,
  recentJobs,
  JOB_SOURCES,
  storedJobScraperConfigSchema,
  jobScraperConfigSchema,
  mapScanFailure,
  scanRequestSchema,
  scanExpiry,
  scanOptionsSchema,
} from "../../../src/modules/jobs-scraper/jobs-scraper.contract";

const validConfig = {
  roles: ["Software Engineer"],
  includedLevels: ["Junior"],
  requiredTechnologies: ["TypeScript"],
  excludedLevels: ["Senior"],
  excludedTechnologies: ["Java"],
  sources: ["LinkedIn"],
  timeRange: "TODAY",
  customStartDate: null,
  customEndDate: null,
  worldwideWorkModes: ["Remote"],
  philippinesWorkModes: [],
};

test("every saved or incoming config uses the three current boards and last seven days", () => {
  for (const schema of [storedJobScraperConfigSchema, jobScraperConfigSchema]) {
    const parsed = schema.parse({
      ...validConfig,
      sources: ["Retired board"],
      timeRange: "CUSTOM",
      customStartDate: "2020-01-01",
    });
    assert.deepEqual(parsed.sources, JOB_SOURCES);
    assert.equal(parsed.timeRange, "LAST_7_DAYS");
    assert.equal(parsed.customStartDate, null);
  }
});

test("job reads switch dates at midnight in Manila and exclude future timestamps", () => {
  const now = new Date("2026-12-23T16:00:15Z");
  const filter = recentJobs(now);
  const day = {
    gte: new Date("2026-12-18T00:00:00Z"),
    lte: new Date("2026-12-24T00:00:00Z"),
  };
  const time = { gte: new Date("2026-12-17T16:00:00Z"), lte: now };
  const unknown = { postedDate: null, postedAt: null };
  assert.deepEqual(filter.OR, [
    { postedDate: day, OR: [{ postedAt: null }, { postedAt: time }] },
    { postedDate: null, postedAt: time },
    { ...unknown, listingUpdatedDate: day },
    { ...unknown, listingUpdatedDate: null, listingCreatedDate: day },
    {
      ...unknown,
      listingUpdatedDate: null,
      listingCreatedDate: null,
      firstSeenAt: time,
    },
  ]);
});

test("normalizes technology aliases and ignores retired preferences", () => {
  const parsed = jobScraperConfigSchema.parse({
    ...validConfig,
    requiredTechnologies: ["ReactJS", "react", "TS", "TypeScript"],
  });

  assert.deepEqual(parsed.requiredTechnologies, ["React", "TypeScript"]);
  assert.equal("roles" in parsed, false);
  assert.equal("excludedTechnologies" in parsed, false);
  assert.equal("philippinesWorkModes" in parsed, false);
  assert.deepEqual(
    jobScraperConfigSchema.parse({
      requiredTechnologies: ["React", "TypeScript"],
    }),
    parsed,
  );
});

test("an empty config stores and reads back, so a new account has one", () => {
  const parsed = jobScraperConfigSchema.safeParse(DEFAULT_JOB_SCRAPER_CONFIG);

  assert.equal(parsed.success, true);
});

test("legacy worldwide preferences cannot enable foreign jobs", () => {
  const config = jobScraperConfigSchema.parse(validConfig);
  assert.equal("worldwideWorkModes" in config, false);
  assert.deepEqual(recentJobs(new Date()).country.in, [
    "Philippines",
    "PH",
    "PHL",
    "Unknown",
  ]);
});

test("automatic scans use only the paired provider selection and server ingestion", () => {
  const input = {
    discovery: "automatic",
    deviceId: "21ff0010-2386-4f80-85cf-d376cb6315d2",
    provider: "claude",
    providers: ["claude", "agy"],
  };
  const parsed = scanOptionsSchema.parse({
    ...input,
    alertHtml: ["untrusted"],
  });
  assert.equal("alertHtml" in parsed, false);
  assert.equal(parsed.mode, "rule-based");
  assert.equal(
    scanOptionsSchema.safeParse({ ...input, providers: [] }).success,
    false,
  );
  assert.equal(
    scanOptionsSchema.safeParse({ ...input, providers: ["codex"] }).success,
    false,
  );
  assert.equal(
    scanOptionsSchema.safeParse({ ...input, mode: "llm-based" }).success,
    false,
  );
});

test("scanId and scannedAt are optional", () => {
  const parsed = scanRequestSchema.safeParse({ config: validConfig });

  assert.equal(parsed.success, true);
  assert.equal(parsed.data!.scanId, undefined);
});

test("legacy requests drop personal preferences before discovery and grading", () => {
  const { config } = scanRequestSchema.parse({
    config: { ...validConfig, sources: [...JOB_SOURCES] },
  });
  assert.deepEqual(config, { sources: JOB_SOURCES });
  assert.deepEqual(
    scanRequestSchema.parse({ config: { sources: ["JobStreet"] } }).config,
    { sources: ["JobStreet"] },
  );
});

test("forwards the AI service's own wording and retryable status", () => {
  const failure = mapScanFailure(503, {
    error: "The embedded browser is unavailable.",
  });

  assert.equal(failure.status, 503);
  assert.match(failure.message, /embedded browser is unavailable/);
});

test("falls back to 502 when the AI service answers with a non-HTTP status", () => {
  const failure = mapScanFailure(0, null);

  assert.equal(failure.status, 502);
  assert.match(failure.message, /The AI service returned 0/);
});

test("discovery inputs stay separate from pasted full listings", () => {
  const listings = [
    { url: "https://ph.jobstreet.com/job/123", content: "Engineer" },
  ];
  assert.equal(scanOptionsSchema.safeParse({}).success, false);
  assert.equal(scanOptionsSchema.safeParse({ listings }).success, true);
  assert.equal(
    scanOptionsSchema.safeParse({ discovery: "codex", listings }).success,
    false,
  );
  assert.equal(
    scanOptionsSchema.safeParse({ discovery: "google", searchText: "   " })
      .success,
    false,
  );
  assert.equal(
    scanOptionsSchema.safeParse({
      discovery: "google",
      searchText: "https://ph.jobstreet.com/job/123 Engineer",
    }).success,
    true,
  );
  assert.equal(
    scanRequestSchema.safeParse({
      config: validConfig,
      discovery: "codex",
      listings,
    }).success,
    true,
  );
});

test("refresh can only use server-selected job targets through Codex", () => {
  const refresh = scanOptionsSchema.parse({
    discovery: "codex",
    refresh: true,
    targets: [{ url: "https://example.org/" }],
  });
  assert.equal("targets" in refresh, false);
  assert.equal(
    scanOptionsSchema.safeParse({
      discovery: "google",
      searchText: "https://example.org/",
      refresh: true,
    }).success,
    false,
  );
});

test("lost search leases expire once and hosted work keeps its deadline", () => {
  const now = new Date("2026-12-24T01:00:00Z");
  const scan = {
    scanStep: "SEARCHING",
    scanLeaseId: "runner",
    scanLeaseUntil: now,
    scanDeadline: new Date(now.getTime() + 60000),
  };
  assert.match(scanExpiry(scan, now) ?? "", /paired computer/);
  assert.equal(scanExpiry({ ...scan, scanLeaseUntil: null }, now), null);
  assert.equal(scanExpiry({ ...scan, scanStep: "READING" }, now), null);
  assert.equal(scanExpiry({ ...scan, scanStep: "ANALYZING" }, now), null);
  assert.match(
    scanExpiry({ ...scan, scanDeadline: now }, now) ?? "",
    /ten-minute/,
  );
});
