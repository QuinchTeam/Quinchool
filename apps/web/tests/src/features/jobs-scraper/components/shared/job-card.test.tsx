import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vite-plus/test";

import { JobCard } from "@/features/jobs-scraper/components/shared/job-card";
import { jobRows } from "@/features/jobs-scraper/matching/job-list.pure";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";
import type { SavedJob } from "@/features/jobs-scraper/types/jobs";

const config: JobScraperConfig = {
  roles: [],
  includedLevels: [],
  requiredTechnologies: [],
  excludedLevels: [],
  excludedTechnologies: [],
  philippinesWorkModes: [],
};

const job: SavedJob = {
  classification: "POTENTIAL",
  company: "Example",
  country: "Philippines",
  firstSeenAt: "2026-12-26T00:00:00.000Z",
  id: "job-1",
  isManualClassification: false,
  isSearchResult: true,
  employmentType: null,
  listingCreatedDate: "2026-12-26",
  listingUpdatedDate: "2026-12-26",
  isNew: true,
  lastSeenAt: "2026-12-26T00:00:00.000Z",
  level: "Unknown",
  location: "Manila",
  matchedSkills: [],
  postedAt: null,
  postedDate: null,
  postedText: null,
  reviewReasons: [],
  source: "LinkedIn",
  summary: "Engineer role",
  title: "Engineer",
  url: "https://www.linkedin.com/jobs/view/123456",
  workMode: "Unclear",
};

function row(overrides: Partial<SavedJob> = {}) {
  return renderToStaticMarkup(
    <JobCard
      config={config}
      {...jobRows([{ ...job, ...overrides }], config)[0]}
      isGeneratingResume={false}
      onGenerateResume={() => {}}
      resumeDisabled={false}
    />,
  );
}

test("compact rows show one date, leaving summaries and notes in the sheet", () => {
  const html = row({
    postedText: "3 hours ago",
    reviewReasons: ["Missing details"],
  });
  assert.equal(html.match(/<time /g)?.length, 1);
  assert.match(html, /Updated /);
  assert.doesNotMatch(
    html,
    /First seen|Created |Posted |Engineer role|3 hours ago|Missing details/,
  );
  assert.match(
    row({ postedDate: "2026-12-24" }),
    /Posted <time dateTime="2026-12-24"/i,
  );
  assert.match(
    row({ postedAt: "2026-12-25T20:00:00Z" }),
    /Posted <time dateTime="2026-12-25T20:00:00Z"/i,
  );
  assert.match(row({ listingUpdatedDate: null }), /Created /);
  assert.match(
    row({ listingUpdatedDate: null, listingCreatedDate: null }),
    /First seen /,
  );
});

test("row actions name their job and link directly to the source", () => {
  const html = row();
  assert.match(html, /aria-label="Job details for Engineer"/);
  assert.match(html, /aria-label="Open Engineer on LinkedIn"/);
  assert.match(html, /aria-label="Generate resume for Engineer"/);
  assert.ok(html.includes('href="' + job.url + '"'));
  assert.match(html, /Manila/);
  assert.match(html, /% match/);
});
