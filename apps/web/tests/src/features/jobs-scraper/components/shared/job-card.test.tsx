import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vite-plus/test";

import { JobCard } from "@/features/jobs-scraper/components/shared/job-card";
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

test("job card labels creation and update dates separately from an unknown posting date", () => {
  const html = renderToStaticMarkup(<JobCard config={config} job={job} />);

  assert.match(html, /Posted on LinkedIn/);
  assert.match(html, /Original posting date unavailable/);
  assert.match(html, /Created on LinkedIn/);
  assert.match(html, /Updated on LinkedIn/);
});
