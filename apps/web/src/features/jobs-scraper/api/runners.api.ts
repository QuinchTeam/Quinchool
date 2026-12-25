import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch } from "@/shared/observability/operation";

export interface Device {
  id: string;
  name: string;
  providers: string[];
  lastSeenAt: string | null;
  online: boolean;
}

export async function runners<T>(path: string, init: RequestInit) {
  const response = await apiFetch(apiUrl("/jobs-scraper/runners" + path), {
    ...withCredentials,
    ...init,
    cache: "no-store",
  });
  return readApiData<T>(response, "Could not reach the runner service.");
}
