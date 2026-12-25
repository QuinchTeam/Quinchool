import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";

export interface ResumeLayout {
  excluded: string[];
  order: Record<string, number[]>;
}

export function requestResumeLayout(init?: RequestInit): Promise<ResumeLayout> {
  return observeOperation("resume-builder.request", async () => {
    const response = await apiFetch(apiUrl("/career-profile/resume-layout"), {
      ...withCredentials,
      headers: { "Content-Type": "application/json" },
      ...init,
    });
    return readApiData<ResumeLayout>(response, "Resume layout request failed");
  });
}
