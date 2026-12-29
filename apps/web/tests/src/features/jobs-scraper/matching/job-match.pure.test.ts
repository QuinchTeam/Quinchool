import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { emptyFilters } from "../../../../../src/features/jobs-scraper/matching/criteria.ts";
import {
  getJobMatch,
  jobSkills,
  matchesFilters,
} from "../../../../../src/features/jobs-scraper/matching/job-match.pure.ts";
import type { JobScraperConfig } from "../../../../../src/features/jobs-scraper/schemas/job-scraper-config.ts";

const config: JobScraperConfig = {
  roles: ["Full Stack Developer", "Software Engineer"],
  includedLevels: ["Mid", "Junior"],
  excludedLevels: ["Senior"],
  requiredTechnologies: ["React", "TypeScript"],
  excludedTechnologies: ["Java", "C++"],
  philippinesWorkModes: ["Hybrid"],
};

type JobDetails = Parameters<typeof getJobMatch>[0];

const job: JobDetails = {
  title: "Full-Stack Developer",
  level: "Mid-level",
  workMode: "Hybrid",
  country: "PH",
  matchedSkills: ["react", "TypeScript", "JavaScript"],
  summary: "",
};

function score(
  details: Partial<JobDetails> = {},
  preferences: Partial<JobScraperConfig> = {},
) {
  return getJobMatch({ ...job, ...details }, { ...config, ...preferences });
}

test("all four categories can match without matching every alternate role or level", () => {
  assert.equal(score().percent, 100);
  assert.equal(score({ country: "Unknown", workMode: "Remote" }).percent, 75);
  assert.equal(score({ country: "Canada" }).percent, 75);
  assert.equal(
    score({ country: "Unknown" }).factors.find(
      (f) => f.label === "Location & mode",
    )?.detail,
    "Unconfirmed",
  );
});

test("a snippet with only a matching title earns only the role points", () => {
  const sparse = {
    level: "Unknown",
    workMode: "Unclear" as const,
    matchedSkills: [],
  };
  assert.equal(score(sparse).percent, 25);
  assert.equal(score({ ...sparse, title: "Accountant" }).percent, 0);
});

test("counts distinct required skills, prorates credit and skips an unset stack", () => {
  assert.equal(score({ matchedSkills: ["React", "REACT"] }).percent, 88);
  assert.equal(
    score({ matchedSkills: [] }, { requiredTechnologies: [] }).percent,
    100,
  );
  assert.equal(
    score({ level: "Senior" }, { requiredTechnologies: [] }).percent,
    67,
  );
});

test("explicit exclusions override credit in their category", () => {
  const result = score({
    title: "Senior Fullstack Developer",
    summary: "Requires C++",
  });
  assert.equal(result.percent, 50);
  assert.deepEqual(
    result.factors.filter((f) => !f.credit).map((f) => f.detail),
    ["Excluded Senior", "Excluded C++"],
  );
});

test("custom stack preferences match saved text without a rescan or changing extracted skills", () => {
  const saved = {
    ...job,
    title: "Senior VueJS Developer",
    summary: "Build services with CustomDB and JavaScript.",
    matchedSkills: ["JavaScript"],
  };
  const preferred = ["Vue.js", "CustomDB", "Java"];
  const filters = { ...emptyFilters, requiredTechnologies: preferred };
  assert.equal(getJobMatch(saved, filters).percent, 67);
  assert.deepEqual(
    [...jobSkills(saved, preferred).values()],
    ["JavaScript", "Vue.js", "CustomDB"],
  );
  assert.ok(!matchesFilters(saved, { ...filters, excludedLevels: ["Senior"] }));
  assert.ok(matchesFilters(saved, emptyFilters));
  assert.deepEqual(saved.matchedSkills, ["JavaScript"]);
});

test("empty settings give a finite score and no categories", () => {
  assert.deepEqual(
    score(
      {},
      {
        roles: [],
        includedLevels: [],
        requiredTechnologies: [],
        philippinesWorkModes: [],
      },
    ),
    { percent: 0, factors: [] },
  );
});

test("filters are optional, combine groups and recognize equivalent titles and technologies", () => {
  const senior = {
    ...job,
    title: "Sr. Front-End Engineer",
    level: "Sr",
    matchedSkills: ["Next.js", "ReactJS", "JavaScript"],
  };
  assert.ok(matchesFilters(senior, emptyFilters));
  assert.ok(!matchesFilters(senior, config));
  const filters: JobScraperConfig = {
    ...emptyFilters,
    roles: ["Backend", "Frontend"],
    includedLevels: ["Senior"],
    requiredTechnologies: ["Next JS", "Python"],
    excludedTechnologies: ["Java"],
  };
  assert.ok(matchesFilters(senior, filters));
  assert.ok(
    !matchesFilters(senior, { ...filters, philippinesWorkModes: ["Remote"] }),
  );
  assert.ok(
    !matchesFilters(senior, { ...filters, excludedTechnologies: ["React"] }),
  );
  assert.equal(getJobMatch(senior, filters).percent, 83);
});
