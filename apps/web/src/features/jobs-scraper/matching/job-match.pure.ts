import type { SavedJob } from "../types/jobs";
import type { JobScraperConfig } from "../schemas/job-scraper-config";

type JobDetails = Pick<
  SavedJob,
  "title" | "level" | "workMode" | "country" | "matchedSkills" | "summary"
>;

type MatchFactor = { label: string; detail: string; credit: number };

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
    .replace(/\bgolang\b/g, "go")
    .replace(/\bllms?\b|\blarge language models?\b/g, "llm")
    .replace(/\bartificial intelligence\b/g, "ai")
    .replace(/\bobject[- ]oriented programming\b/g, "oop")
    .replace(/\bamazon web services\b/g, "aws")
    .replace(/\bgoogle cloud\b/g, "gcp")
    .replace(/\bsr\b/g, "senior")
    .replace(/\bjr\b/g, "junior")
    .replace(/\s+/g, " ");
}

// Match whole terms so Java doesn't match JavaScript and C++ stays literal.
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

export function jobSkills(job: JobDetails, preferred: string[]) {
  const skills = new Map(
    job.matchedSkills.map((name) => [normalizeTerm(name), name]),
  );
  const text = normalizeTerm(job.title + "\n" + job.summary);
  for (const name of preferred) {
    const key = normalizeTerm(name);
    if (!skills.has(key) && hasTerm(text, key)) skills.set(key, name);
  }
  return skills;
}

// Current preferences can change after a scan. Keep fit independent of the saved verdict.
export function getJobMatch(job: JobDetails, config: JobScraperConfig) {
  const factors: MatchFactor[] = [];
  function check(label: string, matched: boolean | null) {
    factors.push({
      label,
      detail:
        matched === null
          ? "Unconfirmed"
          : matched
            ? "Matches"
            : "Doesn't match",
      credit: matched ? 1 : 0,
    });
  }

  function exclude(label: string, term: string) {
    factors.push({ label, detail: "Excluded " + term, credit: 0 });
  }

  if (config.roles.length) {
    check(
      "Role",
      job.title === "Unknown" ? null : !!findTerm(job.title, config.roles),
    );
  }

  const level = job.title + " " + job.level;
  const excludedLevel = findTerm(level, config.excludedLevels);
  if (excludedLevel) {
    exclude("Seniority", excludedLevel);
  } else if (config.includedLevels.length) {
    const included = findTerm(
      job.level === "Unknown" ? job.title : job.level,
      config.includedLevels,
    );
    check(
      "Seniority",
      !included && job.level === "Unknown" ? null : !!included,
    );
  }

  if (config.philippinesWorkModes.length) {
    const mode = job.workMode;
    check(
      "Location & mode",
      mode === "Unclear" || job.country === "Unknown"
        ? null
        : /^(ph|phl|philippines)$/i.test(job.country.trim()) &&
            config.philippinesWorkModes.includes(mode),
    );
  }

  const required = [...new Set(config.requiredTechnologies.map(normalizeTerm))];
  const excludedSkill = findTerm(
    [job.title, job.summary, ...job.matchedSkills].join("\n"),
    config.excludedTechnologies,
  );
  if (excludedSkill) {
    exclude("Stack", excludedSkill);
  } else if (required.length) {
    const skills = jobSkills(job, config.requiredTechnologies);
    const count = required.filter((skill) => skills.has(skill)).length;
    factors.push({
      label: "Stack",
      detail: count + " of " + required.length + " confirmed",
      credit: count / required.length,
    });
  }

  const total = factors.reduce((sum, factor) => sum + factor.credit, 0);
  return {
    percent: factors.length ? Math.round((100 * total) / factors.length) : 0,
    factors,
  };
}

export function matchesFilters(job: JobDetails, filters: JobScraperConfig) {
  return getJobMatch(job, filters).factors.every((factor) => factor.credit > 0);
}
