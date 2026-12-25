"use client";

import { useQuery } from "@tanstack/react-query";
import { jobsOptions } from "./jobs-scraper.query";
import type { JobScraperState } from "../types/jobs";

export function useJobsScraper() {
  return useQuery(jobsOptions);
}
function selectReviewCounts({
  savedJobCount,
  classificationCounts,
}: JobScraperState) {
  return { savedJobCount, classificationCounts };
}

export function useReviewCounts() {
  return useQuery({ ...jobsOptions, select: selectReviewCounts });
}
