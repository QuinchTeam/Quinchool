import type { JobScraperConfig } from "../schemas/job-scraper-config";

export interface JobOrder {
  highestMatch?: boolean;
  latestFirst?: boolean;
}

export type JobListFilters = JobScraperConfig &
  JobOrder & {
    visibleSources?: string[];
  };

export const emptyFilters: JobListFilters = {
  roles: [],
  includedLevels: [],
  excludedLevels: [],
  requiredTechnologies: [],
  excludedTechnologies: [],
  philippinesWorkModes: [],
};

export interface ListFilters {
  filters: JobListFilters;
  setFilters: (filters: JobListFilters) => void;
}
