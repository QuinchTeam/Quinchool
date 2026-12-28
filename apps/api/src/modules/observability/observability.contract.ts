import { contract, type BrowserSpan } from "@quinchool/observability";
import { z } from "zod";

const traceId = z.string().regex(/^(?!0+$)[a-f0-9]{32}$/);
const spanId = z.string().regex(/^(?!0+$)[a-f0-9]{16}$/);
const operation = z
  .string()
  .max(80)
  .refine((name) => {
    const [feature, ...action] = name.split(".");
    return (
      contract.domains.includes(feature) &&
      /^(get|post|put|patch|delete|head|options|request|render|layout|load|save|tile|send-message|avatar\.upload|node|run|tailor|pdf-render|pdf-download|sign-in|sign-out|sign-up|update-user|get-session|request-password-reset|reset-password)$/.test(
        action.join("."),
      )
    );
  });

export const webErrorSchema = z.strictObject({
  eventId: traceId,
  operation,
  traceId,
  spanId,
  type: z.enum(contract.browserErrorTypes),
  status: z.int().min(500).max(599).optional(),
});
export type WebError = z.infer<typeof webErrorSchema>;

const span = z
  .object({
    operation,
    traceId,
    spanId,
    parentSpanId: spanId.optional(),
    startTime: z.number().positive(),
    endTime: z.number().positive(),
    status: z.number().int().min(100).max(599),
    client: z.boolean(),
    eventId: traceId.optional(),
    validationErrors: z.number().int().min(0).max(10000).optional(),
    partialFailure: z.boolean().optional(),
  })
  .strict()
  .refine(
    ({ startTime, endTime }) =>
      endTime >= startTime &&
      endTime - startTime <= 3600000 &&
      Math.abs(endTime - Date.now()) <= 3600000,
  );

export const webTelemetrySchema: z.ZodType<BrowserSpan[]> = z
  .array(span)
  .min(1)
  .max(50);
export type WebTelemetry = z.infer<typeof webTelemetrySchema>;
