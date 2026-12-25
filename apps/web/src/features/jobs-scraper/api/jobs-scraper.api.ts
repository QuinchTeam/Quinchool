import type { JobScraperState } from "../types/jobs";
import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";

export async function requestJobsScraper<T = JobScraperState>(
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
