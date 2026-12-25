"use client";

import { useMutation } from "@tanstack/react-query";
import { requestJobsScraper } from "../api/jobs-scraper.api";
import type { SavedJob } from "../types/jobs";
import { startScanOptions, replaceState } from "./jobs-scraper.mutation";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";

export function useStartScan() {
  return useMutation(startScanOptions);
}

export function useCancelScan() {
  return useMutation({
    mutationFn: (scanId: string) =>
      requestJobsScraper("/scans/" + encodeURIComponent(scanId), {
        method: "DELETE",
      }),
    onSuccess: replaceState,
  });
}

export function useSaveScraperConfig() {
  return useMutation({
    mutationFn: (config: JobScraperConfig) =>
      requestJobsScraper("/config", {
        method: "PUT",
        body: JSON.stringify(config),
      }),
    onSuccess: replaceState,
  });
}

export function useUpdateJobClassification() {
  return useMutation({
    scope: { id: "job-classification" },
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
}
