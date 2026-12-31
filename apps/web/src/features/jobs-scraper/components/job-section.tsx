"use client";

import { useRef } from "react";
import { ListPagination } from "@/shared/components/layout/list-pagination";
import { JobCard } from "./shared/job-card";
import { MoveJobActions } from "./review/move-job-actions";
import { JOBS_PER_PAGE } from "../constants/jobs";
import { useJobPage } from "../hooks/use-job-page.param";
import { useResumeGeneration } from "../hooks/use-resume-generation.workflow";
import type { JobOrder } from "../matching/criteria";
import { jobPage } from "../matching/job-list.pure";
import type { JobScraperConfig } from "../schemas/job-scraper-config";
import type { SavedJob } from "../types/jobs";

export function JobSection({
  config,
  jobs,
  order,
  review = false,
}: {
  config: JobScraperConfig;
  jobs: SavedJob[];
  order?: JobOrder;
  review?: boolean;
}) {
  const { generateResume, generatingJobId, isProfileLoading, isPending } =
    useResumeGeneration();
  const [requestedPage, setPage] = useJobPage();
  const { page, pageCount, rows } = jobPage(jobs, order, requestedPage);
  const list = useRef<HTMLUListElement>(null);

  function openPage(next: number) {
    setPage(next);
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView();
  }

  return (
    <>
      <ul
        ref={list}
        tabIndex={-1}
        className="grid min-w-0 scroll-mt-3 gap-2 outline-none"
      >
        {rows.map(({ job, date }) => (
          <li key={job.id} className="min-w-0">
            <JobCard
              config={config}
              job={job}
              date={date}
              isGeneratingResume={generatingJobId === job.id}
              resumeDisabled={isProfileLoading || isPending}
              onGenerateResume={() => generateResume(job)}
              footer={review ? <MoveJobActions job={job} /> : undefined}
            />
          </li>
        ))}
      </ul>
      {pageCount > 1 && (
        <ListPagination
          noun="job"
          page={page}
          pageSize={JOBS_PER_PAGE}
          total={jobs.length}
          pageCount={pageCount}
          onPage={openPage}
        />
      )}
    </>
  );
}
