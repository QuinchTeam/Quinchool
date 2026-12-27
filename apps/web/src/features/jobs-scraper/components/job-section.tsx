"use client";

import { JobCard } from "./shared/job-card";
import { MoveJobActions } from "./review/move-job-actions";
import { useResumeGeneration } from "../hooks/use-resume-generation.workflow";
import type { JobScraperConfig } from "../schemas/job-scraper-config";
import type { SavedJob } from "../types/jobs";

export function JobSection({
  config,
  jobs,
  review = false,
}: {
  config: JobScraperConfig;
  jobs: SavedJob[];
  review?: boolean;
}) {
  const { generateResume, generatingJobId, isProfileLoading, isPending } =
    useResumeGeneration();

  return (
    <ul className="grid min-w-0 gap-2">
      {jobs.map((job) => (
        <li key={job.id} className="min-w-0">
          <JobCard
            config={config}
            job={job}
            isGeneratingResume={generatingJobId === job.id}
            resumeDisabled={isProfileLoading || isPending}
            onGenerateResume={() => generateResume(job)}
            footer={review ? <MoveJobActions job={job} /> : undefined}
          />
        </li>
      ))}
    </ul>
  );
}
