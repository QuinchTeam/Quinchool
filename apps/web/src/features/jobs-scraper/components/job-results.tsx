"use client";

import { BriefcaseIcon } from "@phosphor-icons/react/dist/ssr/Briefcase";
import Link from "next/link";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Button } from "@/shared/components/ui/button";
import { useJobPage } from "../hooks/use-job-page.param";
import {
  emptyFilters,
  type JobListFilters,
  type ListFilters,
} from "../matching/criteria";
import { filterJobs } from "../matching/job-list.pure";
import type { JobScraperState } from "../types/jobs";
import { formatDateTime } from "../utils/dates";
import { JobFilterBar } from "./job-filter-bar";
import { JobSection } from "./job-section";
import { SourceIssues } from "./source-issues";

export function JobResults({
  state,
  filters,
  setFilters,
}: ListFilters & { state: JobScraperState }) {
  const { total, matching, visible: jobs } = filterJobs(state.jobs, filters);
  const recent = jobs.filter((job) => job.isNew).length;
  const filtered = jobs.length !== total;
  const [, setPage] = useJobPage();

  function changeFilters(next: JobListFilters) {
    setFilters(next);
    setPage(1);
  }

  return (
    <div className="grid min-w-0 gap-3">
      {total > 0 && (
        <JobFilterBar
          jobs={matching}
          filters={filters}
          setFilters={changeFilters}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-baseline gap-2"
          aria-live="polite"
          aria-atomic="true"
        >
          <h2 className="text-sm font-semibold">
            {filtered ? jobs.length + " of " : ""}
            {total} saved {total === 1 ? "job" : "jobs"}
          </h2>
          {recent ? (
            <span className="text-xs text-muted-foreground">{recent} new</span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {state.lastScannedAt ? (
            <p className="text-xs text-muted-foreground">
              Last scanned {formatDateTime(state.lastScannedAt)}
            </p>
          ) : null}
          <SourceIssues issues={state.sourceIssues} />
        </div>
      </div>
      {jobs.length ? (
        <JobSection config={state.config} jobs={jobs} order={filters} />
      ) : filtered ? (
        <EmptyState
          icon={BriefcaseIcon}
          title="No jobs match these filters"
          description={
            total === 1
              ? "Clear filters to see your saved job."
              : "Clear filters to see all " + total + " saved jobs."
          }
          action={
            <Button size="sm" onClick={() => changeFilters(emptyFilters)}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={BriefcaseIcon}
          title="No saved jobs"
          description="No developer jobs from the last seven days or undated leads are available."
          action={
            state.classificationCounts.REJECTED ? (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href="/jobs-scraper/review" />}
              >
                Review scanned jobs
              </Button>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
