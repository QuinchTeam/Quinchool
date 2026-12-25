"use client";

import { useMutation } from "@tanstack/react-query";
import type { CareerProfileValues } from "@/features/career-profile";
import {
  applyTailoredResume,
  type TailoredResume,
} from "@/features/resume-builder/tailoring/resume";
import {
  requestTailoredResume,
  type BuildResumeInput,
} from "../api/resume.api";
import { observeOperation } from "@/shared/observability/operation";

const MAX_FIT_ATTEMPTS = 4;
const MIN_FILL_RATIO = 0.82;

export function useTailorResume(
  careerProfile: CareerProfileValues | null | undefined,
) {
  return useMutation({
    mutationFn: (input: BuildResumeInput) =>
      observeOperation("resume-builder.tailor", async () => {
        const candidates: {
          fillRatio: number;
          pageCount: number;
          tailored: TailoredResume;
        }[] = [];
        let previousResume: TailoredResume | undefined;
        let fit: "expand" | "reduce" | undefined;
        let renderedFillRatio: number | undefined;
        let renderedPageCount: number | undefined;

        for (let attempt = 0; attempt < MAX_FIT_ATTEMPTS; attempt += 1) {
          const tailored = await requestTailoredResume({
            ...input,
            fit,
            previousResume,
            renderedFillRatio,
            renderedPageCount,
          });

          if (!careerProfile) return tailored;

          const { renderResumePdf } =
            await import("@/features/resume-builder/pdf/render");
          const { fillRatio, pageCount } = await renderResumePdf(
            applyTailoredResume(careerProfile, tailored),
          );
          candidates.push({ fillRatio, pageCount, tailored });

          if (pageCount === 1 && fillRatio >= MIN_FILL_RATIO) {
            return tailored;
          }

          fit = pageCount > 1 ? "reduce" : "expand";
          previousResume = tailored;
          renderedFillRatio = fillRatio;
          renderedPageCount = pageCount;
        }

        return (
          candidates
            .filter((candidate) => candidate.pageCount === 1)
            .sort((left, right) => right.fillRatio - left.fillRatio)[0] ??
          candidates.sort((left, right) => left.pageCount - right.pageCount)[0]
        ).tailored;
      }),
  });
}
