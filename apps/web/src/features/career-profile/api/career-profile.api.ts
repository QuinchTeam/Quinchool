import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";
import type { CareerProfileValues } from "@/features/career-profile/schemas/career-profile";

export async function fetchCareerProfile(
  init?: RequestInit,
): Promise<CareerProfileValues | null> {
  return observeOperation("career-profile.request", async () => {
    const response = await apiFetch(apiUrl("/career-profile"), {
      ...withCredentials,
      headers: { "Content-Type": "application/json" },
      ...init,
    });

    return readApiData<CareerProfileValues | null>(
      response,
      "Career profile request failed",
    );
  });
}
