"use client";

import { useIsMutating, useMutationState } from "@tanstack/react-query";
import { ApiError } from "@/shared/clients/http";
import type { JobScraperState } from "../types/jobs";
import { startScanOptions } from "./jobs-scraper.mutation";
// Read from the server state, so a refreshed page still knows a scan is running or failed.
export function useIsScanning(scan: JobScraperState["scan"] | undefined) {
  const starting = useIsMutating(startScanOptions);
  return starting > 0 || scan?.status === "RUNNING";
}

export function useScanError(scan: JobScraperState["scan"] | undefined) {
  const failedStart = useMutationState({
    filters: { mutationKey: startScanOptions.mutationKey },
    select: (mutation) => ({
      error: mutation.state.error,
      submittedAt: mutation.state.submittedAt,
    }),
  }).at(-1);

  if (scan?.status === "FAILED")
    return new Error(scan.error ?? "The job scan failed.");
  if (
    failedStart?.error instanceof ApiError &&
    failedStart.error.status === 422
  )
    return null;
  if (
    failedStart &&
    (!scan?.startedAt || failedStart.submittedAt > Date.parse(scan.startedAt))
  )
    return failedStart.error;
  return null;
}
