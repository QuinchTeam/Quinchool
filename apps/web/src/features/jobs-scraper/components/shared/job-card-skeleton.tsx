import { Card } from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";

export function JobCardSkeleton() {
  return (
    <Card
      variant="minimal"
      className="flex-row flex-wrap items-center gap-4 px-4 py-3"
    >
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-6 w-20" />
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="ml-auto h-8 w-28" />
    </Card>
  );
}
