import type { JobScraperConfig } from "../schemas/job-scraper-config";

export const emptyFilters: JobScraperConfig = {
  roles: [],
  includedLevels: [],
  excludedLevels: [],
  requiredTechnologies: [],
  excludedTechnologies: [],
  philippinesWorkModes: [],
};

export interface ListFilters {
  filters: JobScraperConfig;
  setFilters: (filters: JobScraperConfig) => void;
}
