"use client";

import { useQuery } from "@tanstack/react-query";
import { jobDetailsOptions, jobsOptions } from "./jobs-scraper.query";
import type { JobScraperState } from "../types/jobs";

export function useJobsScraper() {
  return useQuery(jobsOptions);
}

export function useJobDetails(id: string, lastSeenAt: string) {
  return useQuery(jobDetailsOptions(id, lastSeenAt));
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
