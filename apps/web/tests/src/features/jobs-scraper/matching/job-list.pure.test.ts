import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { emptyFilters } from "@/features/jobs-scraper/matching/criteria";
import {
  filterJobs,
  jobPage,
  jobRows,
  toggleSource,
} from "@/features/jobs-scraper/matching/job-list.pure";
import type { SavedJob } from "@/features/jobs-scraper/types/jobs";

function job(id: string, overrides: Partial<SavedJob> = {}): SavedJob {
  return {
    id,
    classification: "POTENTIAL",
    company: "Example",
    country: "Philippines",
    firstSeenAt: "2026-12-28T02:00:00Z",
    isManualClassification: false,
    isSearchResult: false,
    isNew: false,
    lastSeenAt: "2026-12-28T03:00:00Z",
    level: "Mid",
    location: "Manila",
    matchedSkills: ["React", "TypeScript"],
    matchPercent: 100,
    preferredSkills: ["React", "TypeScript"],
    postedAt: null,
    postedDate: "2026-12-26",
    postedText: null,
    reviewReasons: [],
    source: "LinkedIn",
    summary: "",
    title: "Developer",
    url: "https://example.com/" + id,
    workMode: "Remote",
    ...overrides,
  };
}

test("sources can be combined, removed or reset by selecting all three", () => {
  const one = toggleSource([], "LinkedIn");
  const two = toggleSource(one, "JobStreet");
  assert.deepEqual(one, ["LinkedIn"]);
  assert.deepEqual(two, ["LinkedIn", "JobStreet"]);
  assert.deepEqual(toggleSource(two, "LinkedIn"), ["JobStreet"]);
  assert.deepEqual(toggleSource(two, "OnlineJobs.ph"), []);
  assert.deepEqual(toggleSource(one, "LinkedIn"), []);
});

test("board counts include other sources after applying list filters and exclude rejected jobs", () => {
  const jobs = [
    job("linkedin"),
    job("jobstreet", { source: "JobStreet" }),
    job("onlinejobs", { source: "OnlineJobs.ph" }),
    job("excluded", { title: "Accountant" }),
    job("rejected", { classification: "REJECTED" }),
  ];
  const filters = { ...emptyFilters, roles: ["Developer"] };
  const { total, matching, visible } = filterJobs(jobs, {
    ...filters,
    visibleSources: ["LinkedIn", "JobStreet"],
  });
  assert.equal(total, 4);
  assert.deepEqual(matching, jobs.slice(0, 3));
  assert.deepEqual(visible, jobs.slice(0, 2));
  assert.deepEqual(filterJobs(jobs, filters).visible, matching);
  assert.deepEqual(filterJobs(jobs, emptyFilters).visible, jobs.slice(0, 4));
});

test("highest match uses the displayed score and latest breaks ties only when active", () => {
  const jobs = [
    job("partial", {
      postedDate: "2026-12-28",
      matchedSkills: ["React", "Python"],
      matchPercent: 50,
      preferredSkills: ["React"],
    }),
    job("older"),
    job("other board", { source: "JobStreet" }),
    job("newer", { postedDate: "2026-12-27" }),
  ];
  const { visible } = filterJobs(jobs, {
    ...emptyFilters,
    visibleSources: ["LinkedIn"],
    roles: ["Developer"],
  });
  const byMatch = jobRows(visible, { highestMatch: true });
  assert.deepEqual(
    byMatch.map(({ job }) => job.id),
    ["older", "newer", "partial"],
  );
  const both = jobRows(visible, {
    highestMatch: true,
    latestFirst: true,
  });
  assert.deepEqual(
    both.map(({ job }) => [job.id, job.matchPercent]),
    [
      ["newer", 100],
      ["older", 100],
      ["partial", 50],
    ],
  );
  assert.deepEqual(
    jobRows(visible).map(({ job }) => job.id),
    ["partial", "older", "newer"],
  );
});

test("pages split the sorted list by 100 and clamp a page past the end", () => {
  const jobs = Array.from({ length: 205 }, (_, i) =>
    job(String(i), { matchPercent: i }),
  );
  const ids = (requested: number) =>
    jobPage(jobs, { highestMatch: true }, requested).rows.map(
      ({ job }) => job.id,
    );
  assert.equal(ids(1).length, 100);
  assert.equal(ids(1)[0], "204");
  assert.equal(ids(2)[0], "104");
  assert.deepEqual(ids(3), ["4", "3", "2", "1", "0"]);
  assert.deepEqual(ids(9), ids(3));
  const { page, pageCount } = jobPage(jobs, undefined, 9);
  assert.deepEqual([page, pageCount], [3, 3]);
  assert.deepEqual(jobPage([], undefined, 1).rows, []);
});

test("latest uses the row date, comparing date-only values at Manila midnight", () => {
  const jobs = [
    job("posted", { listingUpdatedDate: "2026-12-28" }),
    job("created", { postedDate: null, listingCreatedDate: "2026-12-27" }),
    job("seen", { postedDate: null }),
    job("updated", {
      postedDate: null,
      listingUpdatedDate: "2026-12-28",
      listingCreatedDate: "2026-12-26",
    }),
    job("timed", {
      postedAt: "2026-12-26T17:00:00Z",
      postedDate: "2026-12-27",
    }),
  ];
  const rows = jobRows(jobs, { latestFirst: true });
  assert.deepEqual(
    rows.map(({ job }) => job.id),
    ["seen", "updated", "timed", "created", "posted"],
  );
});
