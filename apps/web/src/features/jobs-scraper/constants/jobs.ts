export const JOB_SOURCES = ["LinkedIn", "JobStreet", "OnlineJobs.ph"] as const;
export const JOB_WORK_MODES = ["Remote", "Hybrid", "Onsite"] as const;
export const JOBS_PER_PAGE = 100;
export const JOB_CLASSIFICATIONS = ["MATCH", "POTENTIAL", "REJECTED"] as const;
export const JOB_CLASSIFICATION_LABELS: Record<
  (typeof JOB_CLASSIFICATIONS)[number],
  string
> = {
  MATCH: "Match",
  POTENTIAL: "Potential",
  REJECTED: "Rejected",
};
