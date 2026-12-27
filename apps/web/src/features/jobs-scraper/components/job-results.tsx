"use client";

import { BriefcaseIcon } from "@phosphor-icons/react/dist/ssr/Briefcase";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import Link from "next/link";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Button } from "@/shared/components/ui/button";
import { AppIcon } from "@/shared/components/ui/icon";
import { JobSection } from "@/features/jobs-scraper/components/job-section";
import { SourceIssues } from "@/features/jobs-scraper/components/source-issues";
import {
  emptyFilters,
  type ListFilters,
} from "@/features/jobs-scraper/matching/criteria";
import { matchesFilters } from "@/features/jobs-scraper/matching/job-match.pure";
import { formatDateTime } from "@/features/jobs-scraper/utils/dates";
import type { JobScraperState } from "@/features/jobs-scraper/types/jobs";

export function JobResults({
  state,
  filters,
  setFilters,
}: ListFilters & { state: JobScraperState }) {
  const all = state.jobs.filter((job) => job.classification !== "REJECTED");
  const savedJobs = all.filter((job) => matchesFilters(job, filters));
  const matches = savedJobs.filter((job) => job.classification === "MATCH");
  const potentialJobs = savedJobs.filter(
    (job) => job.classification === "POTENTIAL",
  );
  if (all.length && !savedJobs.length) {
    return (
      <div className="grid gap-4">
        <SourceIssues
          issues={state.sourceIssues}
          scannedAt={state.lastScannedAt}
        />
        <EmptyState
          icon={BriefcaseIcon}
          title="No jobs match these filters"
          description={
            "Clear filters to see all " + all.length + " saved jobs."
          }
          action={
            <Button size="sm" onClick={() => setFilters(emptyFilters)}>
              Clear filters
            </Button>
          }
        />
      </div>
    );
  }

  if (savedJobs.length === 0) {
    return (
      <div className="grid gap-4">
        <SourceIssues
          issues={state.sourceIssues}
          scannedAt={state.lastScannedAt}
        />
        <div className="min-h-96">
          <EmptyState
            icon={BriefcaseIcon}
            title="No Saved Jobs"
            description={`No Philippine developer jobs with an original posting date today, or an eligible same-day listing creation or update date (when no creation date is known), were saved.${
              state.classificationCounts.REJECTED > 0
                ? ` ${state.classificationCounts.REJECTED} listings were rejected — review them to check the verdicts.`
                : ""
            }`}
            action={
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href="/jobs-scraper/review" />}
              >
                <AppIcon icon={ListChecksIcon} />
                Review scanned jobs
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">
            {savedJobs.length === all.length
              ? all.length
              : savedJobs.length + " of " + all.length}{" "}
            saved {all.length === 1 ? "job" : "jobs"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {savedJobs.filter((job) => job.isNew).length} new in the latest scan
            / {state.classificationCounts.REJECTED} rejected
          </p>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AppIcon icon={ClockIcon} className="size-3.5" />
          Last scanned {formatDateTime(state.lastScannedAt ?? "")}
        </p>
      </div>

      <SourceIssues
        issues={state.sourceIssues}
        scannedAt={state.lastScannedAt}
      />

      {matches.length > 0 ? (
        <JobSection
          config={state.config}
          title="Developer jobs"
          jobs={matches}
        />
      ) : null}
      {potentialJobs.length > 0 ? (
        <JobSection
          config={state.config}
          title="Needs review"
          description="Relevant listings with one or more details to review."
          jobs={potentialJobs}
        />
      ) : null}
    </div>
  );
}
