import { z } from "zod";

export const jobScraperConfigSchema = z.object({
  requiredTechnologies: z
    .array(z.string().trim().min(1).max(80))
    .max(300, "Choose up to 300 preferred technologies."),
});

export type JobScraperConfig = z.infer<typeof jobScraperConfigSchema>;
