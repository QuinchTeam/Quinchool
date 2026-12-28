import { ApiError } from "@/shared/clients/http";
import { queryOptions, type UseQueryResult } from "@tanstack/react-query";
import { requestJobsScraper } from "../api/jobs-scraper.api";
import type { JobScraperState } from "../types/jobs";
import { getTodayInManila, untilManilaMidnight } from "../utils/dates";

export function retryScraperRead(failures: number, error: Error) {
  if (error.name === "TimeoutError") return failures < 1;
  return (
    failures < 4 &&
    (error instanceof TypeError ||
      (error instanceof ApiError &&
        (error.status === 408 || error.status >= 500)))
  );
}

export const jobsOptions = queryOptions({
  queryKey: ["jobs-scraper"],
  retry: retryScraperRead,
  staleTime: 2500,
  queryFn: async ({ client, queryKey, signal }): Promise<JobScraperState> => {
    const cached = client.getQueryData<JobScraperState>(queryKey);
    const options = {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    };
    if (
      cached?.scan.status === "RUNNING" &&
      cached.scan.startedAt &&
      getTodayInManila(new Date(cached.scan.startedAt)) === getTodayInManila()
    ) {
      const scan = await requestJobsScraper<JobScraperState["scan"]>(
        "/status",
        options,
      );
      if (scan.status === "RUNNING" && scan.id === cached.scan.id)
        return { ...cached, scan };
    }
    return requestJobsScraper<JobScraperState>("", options);
  },
  // Scans run in the background on the API; poll until it finishes.
  refetchInterval: (current) =>
    current.state.data?.scan.status === "RUNNING"
      ? 3000
      : untilManilaMidnight(),
});

export function jobDetailsOptions(id: string, lastSeenAt: string) {
  return queryOptions({
    queryKey: [...jobsOptions.queryKey, "details", id, lastSeenAt],
    queryFn: ({ signal }) =>
      requestJobsScraper<{ description: string }>(
        "/jobs/" + encodeURIComponent(id),
        { signal },
      ),
    staleTime: Infinity,
  });
}

export function scanFeedback(query: UseQueryResult<JobScraperState>) {
  const reconnecting =
    query.data?.scan.status === "RUNNING" &&
    (query.isPaused ||
      (query.isRefetchError &&
        (!(query.error instanceof ApiError) ||
          query.error.status >= 500 ||
          query.error.status === 429 ||
          query.error.status === 408)));
  return { reconnecting, error: reconnecting ? null : query.error };
}
