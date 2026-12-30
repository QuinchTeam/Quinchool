import assert from "node:assert/strict";
import { test } from "vite-plus/test";
import { emptyFilters } from "@/features/jobs-scraper/matching/criteria";
import { matchesFilters } from "@/features/jobs-scraper/matching/job-match.pure";

const job = {
  title: "Senior Full Stack Developer",
  level: "Senior",
  workMode: "Hybrid" as const,
  country: "PH",
  matchedSkills: ["React", "TypeScript", "JavaScript"],
};

test("technology filters require a complete tag in the detected stack", () => {
  const filters = { ...emptyFilters, requiredTechnologies: ["Java"] };
  assert.ok(!matchesFilters(job, filters));
  assert.ok(matchesFilters({ ...job, matchedSkills: ["Java"] }, filters));
  assert.ok(!matchesFilters({ ...job, matchedSkills: [] }, filters));
});

test("list filters combine independent groups and recognize earlier spellings", () => {
  const senior = {
    ...job,
    title: "Sr. Front-End Engineer",
    level: "Sr",
    matchedSkills: ["Next.js", "ReactJS", "JavaScript"],
  };
  const filters = {
    ...emptyFilters,
    roles: ["Backend", "Frontend"],
    includedLevels: ["Senior"],
    requiredTechnologies: ["Next JS", "Python"],
  };
  assert.ok(matchesFilters(senior, emptyFilters));
  assert.ok(matchesFilters(senior, filters));
  assert.ok(
    !matchesFilters(senior, { ...filters, philippinesWorkModes: ["Remote"] }),
  );
  assert.ok(
    !matchesFilters(senior, { ...filters, includedLevels: ["Junior"] }),
  );
  assert.ok(!matchesFilters(senior, { ...filters, roles: ["Backend"] }));
  assert.ok(
    !matchesFilters(senior, { ...filters, requiredTechnologies: ["Java"] }),
  );
});
