"use client";

import { toast } from "sonner";

import type { SavedJob } from "@/features/jobs-scraper/types/jobs";
import { useJobsScraperStore } from "@/features/jobs-scraper/store/jobs-scraper-store";
import { useJobResume } from "@/features/resume-builder";

export function useGenerateResume() {
  const { download, isLoading } = useJobResume();
  const generatingJobId = useJobsScraperStore((state) => state.generatingJobId);
  const setGeneratingJobId = useJobsScraperStore(
    (state) => state.setGeneratingJobId,
  );

  async function generateResume(job: SavedJob) {
    setGeneratingJobId(job.id);

    try {
      await download(job.id);
      toast.success(`Resume tailored for ${job.title} downloaded.`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Resume generation failed.",
      );
    } finally {
      setGeneratingJobId(null);
    }
  }

  return {
    generateResume,
    generatingJobId,
    resumeDisabled: isLoading || generatingJobId !== null,
  };
}
