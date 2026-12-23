import * as assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_JOB_SCRAPER_CONFIG,
  storedJobScraperConfigSchema,
  getUnsetScanCriteria,
  jobScraperConfigSchema,
  mapScanFailure,
  scanRequestSchema,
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

test("retired boards disappear from saved preferences without widening a scan", () => {
  const mixed = { ...validConfig, sources: ["Retired board", "JobStreet"] };
  assert.deepEqual(storedJobScraperConfigSchema.parse(mixed).sources, [
    "JobStreet",
  ]);
  assert.equal(jobScraperConfigSchema.safeParse(mixed).success, false);
  const retired = storedJobScraperConfigSchema.parse({
    ...validConfig,
    sources: ["Retired board"],
  });
  assert.deepEqual(getUnsetScanCriteria(retired), ["a source"]);
  assert.equal(scanRequestSchema.safeParse({ config: retired }).success, false);
});

test("dedupes criteria case-insensitively and keeps the first spelling", () => {
  const parsed = jobScraperConfigSchema.parse({
    ...validConfig,
    roles: ["Software Engineer", "software engineer", "Full Stack Engineer"],
  });

  assert.deepEqual(parsed.roles, ["Software Engineer", "Full Stack Engineer"]);
});

test("an empty config stores and reads back, so a new account has one", () => {
  const parsed = jobScraperConfigSchema.safeParse(DEFAULT_JOB_SCRAPER_CONFIG);

  assert.equal(parsed.success, true);
});

test("a config missing what a scan needs names every unset criterion", () => {
  const unset = getUnsetScanCriteria(DEFAULT_JOB_SCRAPER_CONFIG);

  assert.deepEqual(unset, ["a role", "a level", "a location and work mode"]);
});

test("a filled config has nothing left to set", () => {
  const config = jobScraperConfigSchema.parse(validConfig);

  assert.deepEqual(getUnsetScanCriteria(config), []);
});

test("a CUSTOM range needs both dates", () => {
  const parsed = jobScraperConfigSchema.safeParse({
    ...validConfig,
    timeRange: "CUSTOM",
    customStartDate: "2026-08-20",
    customEndDate: null,
  });

  assert.equal(parsed.success, false);
  assert.match(parsed.error!.issues[0]!.message, /both custom range dates/);
});

test("a CUSTOM range may not run backwards", () => {
  const parsed = jobScraperConfigSchema.safeParse({
    ...validConfig,
    timeRange: "CUSTOM",
    customStartDate: "2026-08-25",
    customEndDate: "2026-08-20",
  });

  assert.equal(parsed.success, false);
  assert.match(parsed.error!.issues[0]!.message, /start on or before/);
});

test("an old but well-formed CUSTOM range still scans", () => {
  // Seven-day recency is a save rule; an older saved range must still scan.
  const parsed = jobScraperConfigSchema.safeParse({
    ...validConfig,
    timeRange: "CUSTOM",
    customStartDate: "2020-01-01",
    customEndDate: "2020-01-05",
  });

  assert.equal(parsed.success, true);
});

test("scanId and scannedAt are optional", () => {
  const parsed = scanRequestSchema.safeParse({ config: validConfig });

  assert.equal(parsed.success, true);
  assert.equal(parsed.data!.scanId, undefined);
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
