import { z } from "zod";

import { JOB_WORK_MODES } from "@/features/jobs-scraper/constants/jobs";

const criterionSchema = z.string().trim().min(1).max(80);
const criteriaSchema = z
  .array(criterionSchema)
  .max(30)
  .transform(uniqueStrings);

export const jobScraperConfigSchema = z.object({
  roles: criteriaSchema,
  includedLevels: criteriaSchema,
  requiredTechnologies: criteriaSchema,
  excludedLevels: criteriaSchema,
  excludedTechnologies: criteriaSchema,
  philippinesWorkModes: z
    .array(z.enum(JOB_WORK_MODES))
    .transform(uniqueStrings),
});

export type JobScraperConfig = z.infer<typeof jobScraperConfigSchema>;

function uniqueStrings<T extends string>(values: T[]): T[] {
  const seen = new Set<string>();

  return values.filter((value) => {
    const key = value.toLowerCase();

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
