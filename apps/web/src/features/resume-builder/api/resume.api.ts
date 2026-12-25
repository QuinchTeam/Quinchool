import type { BuildResumeValues } from "../schemas/build-resume";
import type { TextGenerationModelId } from "@/features/text-generation";
import type { TailoredResume } from "../tailoring/resume";
import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch } from "@/shared/observability/operation";

export type BuildResumeInput =
  | { modelId: TextGenerationModelId; jobId: string; jobRequirement?: never }
  | (BuildResumeValues & { jobId?: never });

export async function requestTailoredResume(
  input: BuildResumeInput & {
    fit?: "expand" | "reduce";
    previousResume?: TailoredResume;
    renderedFillRatio?: number;
    renderedPageCount?: number;
  },
) {
  const response = await apiFetch(apiUrl("/build-resume/tailored-resumes"), {
    ...withCredentials,
    headers: { "Content-Type": "application/json" },
    method: "POST",
    body: JSON.stringify(input),
  });
  return readApiData<TailoredResume>(
    response,
    "Resume tailoring request failed",
  );
}
