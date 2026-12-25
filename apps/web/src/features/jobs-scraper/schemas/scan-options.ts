import { z } from "zod";

export const scanOptions = z.object({
  deviceId: z.string().min(1),
  provider: z.string().optional(),
  providers: z.array(z.string()),
});

export type ScanOptions = z.infer<typeof scanOptions>;
