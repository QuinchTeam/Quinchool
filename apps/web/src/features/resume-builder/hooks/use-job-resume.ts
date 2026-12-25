"use client";

import { useCareerProfile } from "@/features/career-profile";
import { DEFAULT_TEXT_GENERATION_MODEL_ID } from "@/features/text-generation";
import { applyTailoredResume } from "../tailoring/resume";
import { useResumeBuilder } from "./use-resume-builder";

export function useJobResume() {
  const { careerProfile, isLoading } = useCareerProfile();
  const { buildResume } = useResumeBuilder(careerProfile);

  async function download(jobId: string) {
    if (!careerProfile) {
      throw new Error("Add your career profile before generating a resume.");
    }

    const tailored = await buildResume.mutateAsync({
      jobId,
      modelId: DEFAULT_TEXT_GENERATION_MODEL_ID,
    });
    const { downloadResumePdf } = await import("../pdf/render");
    await downloadResumePdf(applyTailoredResume(careerProfile, tailored));
  }

  return { download, isLoading };
}
