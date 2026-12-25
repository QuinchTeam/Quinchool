import { z } from "zod";

export const profileNameSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
});

export type ProfileNameValues = z.infer<typeof profileNameSchema>;
