import assert from "node:assert/strict";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vite-plus/test";

import { JobDetails } from "@/features/jobs-scraper/components/shared/job-details";
import { Sheet } from "@/shared/components/ui/sheet";
import type { SavedJob } from "@/features/jobs-scraper/types/jobs";

function details(
  matchedSkills: string[],
  preferredSkills: string[],
  matchPercent: number,
) {
  const job: SavedJob = {
    id: "job",
    title: "Developer",
    classification: "POTENTIAL",
    company: "Example",
    country: "PH",
    firstSeenAt: "2026-12-28T00:00:00Z",
    lastSeenAt: "2026-12-28T00:00:00Z",
    isManualClassification: false,
    isSearchResult: true,
    isNew: false,
    level: "Unknown",
    location: "Manila",
    matchedSkills,
    preferredSkills,
    matchPercent,
    postedAt: null,
    postedDate: null,
    postedText: null,
    reviewReasons: [],
    source: "LinkedIn",
    summary: "",
    url: "https://www.linkedin.com/jobs/view/123",
    workMode: "Unclear",
  };
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Sheet>
        <JobDetails
          job={job}
          config={{ requiredTechnologies: preferredSkills }}
          date={{ label: "First seen", value: job.firstSeenAt }}
          location="Manila"
          isGeneratingResume={false}
          resumeDisabled={false}
          onGenerateResume={() => {}}
        />
      </Sheet>
    </QueryClientProvider>,
  );
}

test("only detected technologies outside the preferred list offer an add action", () => {
  const html = details(["React", "Docker"], ["React"], 50);
  assert.match(html, /50% match for Developer/);
  assert.match(html, /1 of 2 preferred/);
  assert.match(html, /aria-label="Add Docker to preferred technologies"/);
  assert.doesNotMatch(html, /Add React to preferred technologies/);

  const updated = details(["React", "Docker"], ["React", "Docker"], 100);
  assert.match(updated, /100% match for Developer/);
  assert.doesNotMatch(updated, /to preferred technologies|Select \+/);
});

test("a listing without technology evidence has no badges to add", () => {
  const html = details([], [], 0);
  assert.match(html, /No technologies detected/);
  assert.doesNotMatch(html, /to preferred technologies/);
});
