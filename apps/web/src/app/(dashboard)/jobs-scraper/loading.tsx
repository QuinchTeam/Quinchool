import { Skeleton } from "@/components/ui/skeleton";
import { LoadingResults } from "@/features/jobs-scraper/components/loading-results";

export default function Loading() {
  return (
    <main className="min-h-full" aria-busy="true">
      <div className="grid gap-2 px-6 pt-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-5 w-2/3" />
      </div>
      <div className="grid w-full gap-8 px-6 py-6 lg:grid-cols-4">
        <aside className="grid content-start gap-6">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-72 w-full" />
        </aside>
        <section className="min-w-0 lg:col-span-3">
          <LoadingResults />
        </section>
      </div>
    </main>
  );
}
