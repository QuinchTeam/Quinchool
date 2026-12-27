"use client";

import { scanFeedback } from "@/features/jobs-scraper/hooks/jobs-scraper.query";

import { BriefcaseIcon } from "@phosphor-icons/react/dist/ssr/Briefcase";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorState } from "@/shared/components/feedback/error-state";
import { JobSection } from "../job-section";
import { JobCardSkeleton } from "@/features/jobs-scraper/components/shared/job-card-skeleton";
import { useJobsScraper } from "@/features/jobs-scraper/hooks/use-jobs-scraper.query";
import { useReviewFilter } from "@/features/jobs-scraper/hooks/use-review-filter.param";

export function ReviewJobList() {
  const query = useJobsScraper();
  const { data: state, isLoading, refetch } = query;
  const { error } = scanFeedback(query);
  const [filter] = useReviewFilter();
  const jobs =
    state?.jobs.filter(
      (job) => filter === "ALL" || job.classification === filter,
    ) ?? [];

  if (isLoading) {
    return <ReviewLoading />;
  }
  if (error) {
    return <ErrorState error={error} retry={() => void refetch()} />;
  }
  if (!state || jobs.length === 0) {
    return (
      <div className="min-h-96">
        <EmptyState
          icon={BriefcaseIcon}
          title="Nothing Here"
          description="No scanned job carries this verdict yet."
        />
      </div>
    );
  }

  return <JobSection config={state.config} jobs={jobs} review />;
}

function ReviewLoading() {
  return (
    <output
      className="grid gap-2"
      aria-busy="true"
      aria-label="Loading scanned jobs"
    >
      {[0, 1, 2, 3].map((item) => (
        <JobCardSkeleton key={item} />
      ))}
    </output>
  );
}
