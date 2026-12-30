import type {
  JOB_CLASSIFICATIONS,
  JOB_SOURCES,
  JOB_WORK_MODES,
} from "@/features/jobs-scraper/constants/jobs";
import type { JobScraperConfig } from "@/features/jobs-scraper/schemas/job-scraper-config";

export interface SavedJob {
  classification: (typeof JOB_CLASSIFICATIONS)[number];
  company: string;
  country: string;
  firstSeenAt: string;
  id: string;
  isManualClassification: boolean;
  isSearchResult: boolean;
  employmentType?: string | null;
  listingCreatedDate?: string | null;
  listingUpdatedDate?: string | null;
  isNew: boolean;
  lastSeenAt: string;
  level: string;
  location: string;
  matchedSkills: string[];
  matchPercent: number;
  preferredSkills: string[];
  postedAt: string | null;
  postedDate: string | null;
  postedText: string | null;
  reviewReasons: string[];
  source: string;
  summary: string;
  title: string;
  url: string;
  workMode: (typeof JOB_WORK_MODES)[number] | "Unclear";
}

export interface JobScraperState {
  classificationCounts: Record<SavedJob["classification"], number>;
  config: JobScraperConfig;
  jobs: SavedJob[];
  lastScannedAt: string | null;
  newJobCount: number;
  savedJobCount: number;
  scan: {
    id?: string | null;
    error: string | null;
    startedAt: string | null;
    status: "IDLE" | "RUNNING" | "FAILED";
    step: "SEARCHING" | "READING" | "ANALYZING" | "SAVING" | null;
    stepCount: number | null;
  };
  sourceIssues: JobSourceIssue[];
}

export interface JobSourceIssue {
  message: string;
  source: (typeof JOB_SOURCES)[number];
}
