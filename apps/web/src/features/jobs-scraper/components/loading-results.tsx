import { Skeleton } from "@/shared/components/ui/skeleton";
import { JobCardSkeleton } from "@/features/jobs-scraper/components/shared/job-card-skeleton";

export function LoadingResults() {
  return (
    <output className="grid gap-4" aria-busy="true" aria-label="Loading jobs">
      <div className="flex items-end justify-between">
        <div className="grid gap-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-4 w-36" />
        </div>
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="grid gap-2">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <JobCardSkeleton key={item} />
        ))}
      </div>
    </output>
  );
}
