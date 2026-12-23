"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { JobResults } from "@/features/jobs-scraper/components/job-results";
import { ScanProgressCard } from "@/features/jobs-scraper/components/scan-progress-card";
import { JobCardSkeleton } from "@/features/jobs-scraper/components/shared/job-card-skeleton";
import {
  useJobsScraper,
  useScanStatus,
} from "@/features/jobs-scraper/hooks/use-jobs-scraper";

import type { ListFilters } from "@/features/jobs-scraper/lib/criteria";

export function JobsScraperResults(props: ListFilters) {
  const { error, isLoading, refetch, state, reconnecting } = useJobsScraper();
  const { error: scanError, isScanning } = useScanStatus();
  const status = state?.scan.status;
  const previousStatus = useRef(status);
  const previousScan = useRef(state?.lastScannedAt);

  // Toast only on a RUNNING -> IDLE change seen by polling, never on a plain page load.
  useEffect(() => {
    if (
      previousStatus.current === "RUNNING" &&
      status === "IDLE" &&
      state?.lastScannedAt &&
      state.lastScannedAt !== previousScan.current
    ) {
      const count = state?.newJobCount ?? 0;
      toast.success("Scan complete", {
        description:
          count === 0
            ? "Review saved jobs and scan details below."
            : `${count} new ${count === 1 ? "job" : "jobs"} found.`,
      });
    }
    previousStatus.current = status;
    previousScan.current = state?.lastScannedAt;
  }, [status, state?.newJobCount, state?.lastScannedAt]);

  if (isLoading) {
    return <LoadingResults />;
  }
  if (error) {
    return <ErrorState error={error} retry={() => void refetch()} />;
  }

  // Earlier results stay visible while a rescan runs or after one fails.
  const banner =
    isScanning && state ? (
      <>
        {reconnecting ? (
          <p role="status" className="text-sm text-muted-foreground">
            Reconnecting… Showing the last known scan progress.
          </p>
        ) : null}
        <ScanProgressCard state={state} />
      </>
    ) : scanError ? (
      <ErrorState
        error={scanError}
        failureTitle={status === "FAILED" ? "Scan stopped" : undefined}
        retry={() =>
          document
            .querySelector<HTMLFormElement>("#scan-options")
            ?.requestSubmit()
        }
      />
    ) : null;

  if (banner && !state?.jobs.some((job) => job.classification !== "REJECTED")) {
    return banner;
  }
  if (state?.lastScannedAt) {
    return (
      <div className="grid gap-6">
        {banner}
        <JobResults state={state} {...props} />
      </div>
    );
  }

  return (
    <div className="grid min-h-96 gap-6">
      {banner}
      <EmptyState
        icon={MagnifyingGlassIcon}
        title="No Scan Yet"
        description="Scan for developer jobs posted today in the Philippines."
      />
    </div>
  );
}

function LoadingResults() {
  return (
    <output className="grid gap-4" aria-busy="true" aria-label="Loading jobs">
      <div className="flex items-end justify-between">
        <div className="grid gap-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-4 w-36" />
        </div>
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="grid gap-4">
        {[0, 1, 2].map((item) => (
          <JobCardSkeleton key={item} />
        ))}
      </div>
    </output>
  );
}
