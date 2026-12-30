import type { JobListFilters } from "./criteria";
import type { SavedJob } from "../types/jobs";

type JobDetails = Pick<
  SavedJob,
  "title" | "level" | "workMode" | "country" | "matchedSkills"
>;

export function normalizeTerm(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\bfull[\s‐‑–-]*stack\b/g, "full stack")
    .replace(/\b(front|back)[\s‐‑–-]*end\b/g, "$1end")
    .replace(/\bforward[- ]deployed\b/g, "forward deployed")
    .replace(/\b(next|node|nest|vue|express|react)[. -]?js\b/g, "$1js")
    .replace(/\b(react|vue|express)js\b/g, "$1")
    .replace(/\bpostgres(?:ql)?\b/g, "postgresql")
    .replace(/\bdotnet\b/g, ".net")
    .replace(/\btype\s*script\b|\bts\b/g, "typescript")
    .replace(/\bjava\s*script\b|\bjs\b/g, "javascript")
    .replace(/\bsr\b/g, "senior")
    .replace(/\bjr\b/g, "junior")
    .replace(/\s+/g, " ");
}

// Match whole role and level terms so short filters do not match parts of words.
function hasTerm(value: string, key: string) {
  const start = /^\w/.test(key) ? "\\b" : "";
  const end = /\w$/.test(key) ? "\\b" : "";
  return (
    key &&
    new RegExp(start + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + end).test(
      value,
    )
  );
}

function findTerm(text: string, terms: string[]) {
  const value = normalizeTerm(text);
  return terms.find((term) => hasTerm(value, normalizeTerm(term)));
}

export function matchesFilters(job: JobDetails, filters: JobListFilters) {
  if (filters.roles.length && !findTerm(job.title, filters.roles)) return false;
  if (
    filters.includedLevels.length &&
    !findTerm(
      job.level === "Unknown" ? job.title : job.level,
      filters.includedLevels,
    )
  )
    return false;
  if (
    filters.philippinesWorkModes.length &&
    (job.workMode === "Unclear" ||
      !/^(ph|phl|philippines)$/i.test(job.country.trim()) ||
      !filters.philippinesWorkModes.includes(job.workMode))
  )
    return false;
  if (!filters.requiredTechnologies.length) return true;
  const skills = new Set(job.matchedSkills.map(normalizeTerm));
  return filters.requiredTechnologies.some((name) =>
    skills.has(normalizeTerm(name)),
  );
}
