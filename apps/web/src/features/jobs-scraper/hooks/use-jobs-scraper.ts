"use client";

import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  JobScraperState,
  SavedJob,
} from "@/features/jobs-scraper/types/jobs";
import { getTodayInManila, untilManilaMidnight } from "../utils/dates";
import type { ScanOptions } from "@/features/jobs-scraper/schemas/scan-options";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";
import {
  ApiError,
  apiUrl,
  readApiData,
  withCredentials,
} from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";

const JOBS_SCRAPER_KEY = ["jobs-scraper"] as const;
const SCAN_KEY = [...JOBS_SCRAPER_KEY, "scan"] as const;

async function requestJobsScraper<T = JobScraperState>(
  path = "",
  init?: RequestInit,
): Promise<T> {
  return observeOperation("jobs-scraper.request", async () => {
    const response = await apiFetch(apiUrl(`/jobs-scraper${path}`), {
      ...withCredentials,
      ...(init?.body && { headers: { "Content-Type": "application/json" } }),
      ...init,
    });

    return readApiData<T>(response, "Jobs scraper request failed.");
  });
}

export function useJobsScraper() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: JOBS_SCRAPER_KEY,
    staleTime: 2500,
    queryFn: async ({ signal }) => {
      const cached =
        queryClient.getQueryData<JobScraperState>(JOBS_SCRAPER_KEY);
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
  async function replaceState(state: JobScraperState) {
    // A late status response must not undo a successful cancellation or scan start.
    await queryClient.cancelQueries({
      queryKey: JOBS_SCRAPER_KEY,
      exact: true,
    });
    queryClient.setQueryData(JOBS_SCRAPER_KEY, state);
  }
  const scan = useMutation({
    mutationKey: SCAN_KEY,
    mutationFn: (options: ScanOptions) => {
      return requestJobsScraper("/scans", {
        method: "POST",
        body: JSON.stringify({
          discovery: "automatic",
          deviceId: options.deviceId,
          provider: options.providers[0] ?? options.provider,
          providers: options.providers,
        }),
      });
    },
    onSuccess: replaceState,
    // A lost POST response can still mean the server started this scan.
    onError: () =>
      queryClient.invalidateQueries({
        queryKey: JOBS_SCRAPER_KEY,
        exact: true,
      }),
  });
  const cancel = useMutation({
    mutationFn: (scanId: string) =>
      requestJobsScraper("/scans/" + encodeURIComponent(scanId), {
        method: "DELETE",
      }),
    onSuccess: replaceState,
  });
  const saveConfig = useMutation({
    mutationFn: (config: JobScraperConfig) =>
      requestJobsScraper("/config", {
        method: "PUT",
        body: JSON.stringify(config),
      }),
    onSuccess: replaceState,
  });

  const updateClassification = useMutation({
    mutationFn: ({
      classification,
      id,
    }: {
      classification: SavedJob["classification"];
      id: string;
    }) =>
      requestJobsScraper(`/jobs/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ classification }),
      }),
    onSuccess: replaceState,
  });

  const reconnecting =
    query.data?.scan.status === "RUNNING" &&
    (query.isPaused ||
      (query.isRefetchError &&
        (!(query.error instanceof ApiError) ||
          query.error.status >= 500 ||
          query.error.status === 429 ||
          query.error.status === 408)));
  return {
    reconnecting,
    error: reconnecting ? null : query.error,
    isLoading: query.isLoading,
    refetch: query.refetch,
    saveConfig,
    cancel,
    scan,
    state: query.data,
    updateClassification,
  };
}

// Read from the server state, so a refreshed page still knows a scan is running or failed.
export function useScanStatus() {
  const { state } = useJobsScraper();
  const starting = useMutationState({
    filters: { mutationKey: SCAN_KEY, status: "pending" },
  });
  const failedStart = useMutationState({
    filters: { mutationKey: SCAN_KEY },
    select: (mutation) => ({
      error: mutation.state.error,
      submittedAt: mutation.state.submittedAt,
    }),
  }).at(-1);

  return {
    error:
      state?.scan.status === "FAILED"
        ? new Error(state.scan.error ?? "The job scan failed.")
        : failedStart &&
            (!state?.scan.startedAt ||
              failedStart.submittedAt > Date.parse(state.scan.startedAt))
          ? failedStart.error
          : null,
    isScanning: starting.length > 0 || state?.scan.status === "RUNNING",
  };
}
