import * as assert from "node:assert/strict";
import { test } from "node:test";

import {
  distinctTechnologies,
  technologyMatcher,
} from "../../../src/modules/jobs-scraper/technologies.contract";

test("score counts only distinct technologies detected on the job", () => {
  const match = technologyMatcher(["React", "TypeScript", "Python"]);
  assert.deepEqual(match(["React", "react.js", "TS", "JavaScript"]), {
    matchPercent: 67,
    matchedSkills: ["React", "TypeScript", "JavaScript"],
    preferredSkills: ["React", "TypeScript"],
  });
  assert.equal(match(["React"]).matchPercent, 100);
  assert.equal(match(["Python", "Django", "Docker", "Redis"]).matchPercent, 25);
  assert.equal(match([]).matchPercent, 0);
  assert.equal(technologyMatcher([])(["React"]).matchPercent, 0);
});

test("adding a preferred badge changes all affected scores without changing scan evidence", () => {
  const skills = ["React", "PostgreSQL", "Docker", "K8s", "JavaScript"];
  const before = technologyMatcher(["React", "Postgres", "JS"]);
  const after = technologyMatcher(["React", "Postgres", "JS", "Kubernetes"]);
  assert.equal(before(skills).matchPercent, 60);
  assert.equal(after(skills).matchPercent, 80);
  assert.equal(after(["K8s", "Docker"]).matchPercent, 50);
  assert.equal(before(skills).matchPercent, 60);
  assert.deepEqual(skills, [
    "React",
    "PostgreSQL",
    "Docker",
    "K8s",
    "JavaScript",
  ]);
});

test("canonical names collapse aliases without merging related technologies", () => {
  assert.deepEqual(
    distinctTechnologies([
      "React",
      "ReactJS",
      "Next JS",
      "next.js",
      "K8s",
      "Kubernetes",
      "MSSQL",
      "SQL Server",
      "C#",
      "C++",
      "C",
      "CustomDB",
      "customdb",
      " ",
    ]),
    [
      "React",
      "Next.js",
      "Kubernetes",
      "SQL Server",
      "C#",
      "C++",
      "C",
      "CustomDB",
    ],
  );
  const match = technologyMatcher(["C", "Java", "React", "SQL", ".NET"]);
  assert.equal(
    match(["C#", "C++", "JavaScript", "React Native", "SQL Server", "ASP.NET"])
      .matchPercent,
    0,
  );
  assert.deepEqual(
    technologyMatcher(["CUSTOMDB"])(["CustomDB"]).preferredSkills,
    ["CustomDB"],
  );
});
