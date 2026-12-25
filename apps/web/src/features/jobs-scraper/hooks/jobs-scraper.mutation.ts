import {
  mutationOptions,
  type MutationFunctionContext,
} from "@tanstack/react-query";
import { requestJobsScraper } from "../api/jobs-scraper.api";
import { jobsOptions } from "./jobs-scraper.query";
import type { JobScraperState } from "../types/jobs";
import type { ScanOptions } from "@/features/jobs-scraper/schemas/scan-options";

export async function replaceState(
  state: JobScraperState,
  _variables: unknown,
  _result: unknown,
  { client }: MutationFunctionContext,
) {
  // A late status response must not undo a successful cancellation or scan start.
  const { queryKey } = jobsOptions;
  await client.cancelQueries({ queryKey, exact: true });
  client.setQueryData(queryKey, state);
}

export const startScanOptions = mutationOptions({
  mutationKey: [...jobsOptions.queryKey, "scan"],
  mutationFn: (options: ScanOptions) =>
    requestJobsScraper("/scans", {
      method: "POST",
      body: JSON.stringify({
        discovery: "automatic",
        deviceId: options.deviceId,
        provider: options.providers[0] ?? options.provider,
        providers: options.providers,
      }),
    }),
  onSuccess: replaceState,
  // A lost POST response can still mean the server started this scan.
  onError: (_error, _options, _result, { client }) =>
    client.invalidateQueries({ queryKey: jobsOptions.queryKey, exact: true }),
});
