import type { SavedJob } from "./types";
import type { JobScraperConfig } from "../validations/job-scraper-config";

type JobDetails = Pick<
  SavedJob,
  "title" | "level" | "workMode" | "country" | "matchedSkills" | "summary"
>;

type MatchFactor = { label: string; detail: string; credit: number };

function normalize(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\bfull[\s‐‑–-]*stack\b/g, "full stack")
    .replace(/\s+/g, " ");
}

// Match whole terms so Java doesn't match JavaScript and C++ stays literal.
function findTerm(text: string, terms: string[]) {
  const value = normalize(text);
  return terms.find((term) => {
    const key = normalize(term);
    const start = /^\w/.test(key) ? "\\b" : "";
    const end = /\w$/.test(key) ? "\\b" : "";
    return (
      key &&
      new RegExp(start + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + end).test(
        value,
      )
    );
  });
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

  if (config.worldwideWorkModes.length || config.philippinesWorkModes.length) {
    const mode = job.workMode;
    const worldwide =
      mode !== "Unclear" && config.worldwideWorkModes.includes(mode);
    const local =
      mode !== "Unclear" && config.philippinesWorkModes.includes(mode);
    const unknown =
      mode === "Unclear" || (!worldwide && local && job.country === "Unknown");
    const allowed =
      worldwide || (local && /^(ph|philippines)$/i.test(job.country.trim()));
    check("Location & mode", unknown ? null : allowed);
  }

  const required = config.requiredTechnologies;
  const skills = new Set(job.matchedSkills.map(normalize));
  const excludedSkill = findTerm(
    [job.title, job.summary, ...job.matchedSkills].join("\n"),
    config.excludedTechnologies,
  );
  if (excludedSkill) {
    exclude("Stack", excludedSkill);
  } else if (required.length) {
    const count = required.filter((skill) =>
      skills.has(normalize(skill)),
    ).length;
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
