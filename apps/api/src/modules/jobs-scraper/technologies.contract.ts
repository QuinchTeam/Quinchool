import catalog from "@quinchool/job-technologies";

const names = new Map<string, string>();
for (const [name, aliases] of Object.entries(catalog)) {
  for (const value of [name, ...aliases]) names.set(value.toLowerCase(), name);
}

export function distinctTechnologies(values: string[]) {
  const result = new Map<string, string>();
  for (const value of values) {
    const label = value.trim().replace(/\s+/g, " ");
    const skill = names.get(label.toLowerCase()) ?? label;
    const key = skill.toLowerCase();
    if (key && !result.has(key)) result.set(key, skill);
  }
  return [...result.values()];
}

// Preferences change independently of scans, so score the saved evidence at read time.
export function technologyMatcher(preferences: string[]) {
  const preferred = new Set(
    distinctTechnologies(preferences).map((name) => name.toLowerCase()),
  );
  return (detected: string[]) => {
    const matchedSkills = distinctTechnologies(detected);
    const preferredSkills = matchedSkills.filter((name) =>
      preferred.has(name.toLowerCase()),
    );
    const matchPercent = matchedSkills.length
      ? Math.round((100 * preferredSkills.length) / matchedSkills.length)
      : 0;
    return { matchedSkills, preferredSkills, matchPercent };
  };
}
