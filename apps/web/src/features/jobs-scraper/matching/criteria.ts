import type { JOB_WORK_MODES } from "../constants/jobs";

export interface JobOrder {
  highestMatch?: boolean;
  latestFirst?: boolean;
}

export interface JobListFilters extends JobOrder {
  visibleSources?: string[];
  roles: string[];
  includedLevels: string[];
  requiredTechnologies: string[];
  philippinesWorkModes: (typeof JOB_WORK_MODES)[number][];
}

export const emptyFilters: JobListFilters = {
  roles: [],
  includedLevels: [],
  requiredTechnologies: [],
  philippinesWorkModes: [],
};

export interface ListFilters {
  filters: JobListFilters;
  setFilters: (filters: JobListFilters) => void;
}
