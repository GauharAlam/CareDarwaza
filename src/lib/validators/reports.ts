import { z } from "zod";
import { createApiResponseSchema } from "./common";

/**
 * Turns what a person types into one dialable Indian number, or null.
 * Accepts mobiles, landlines with their area code, and 1800/1860 numbers.
 * Short codes such as 108 are refused: they are not a hospital's own number.
 */
export function normalizeIndianPhone(raw: string): string | null {
  if (!/^[0-9+\-() .]{6,24}$/.test(raw.trim())) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  if (/^18[06]0[0-9]{6,7}$/.test(digits)) return digits;
  const national = digits.replace(/^(0091|091|91(?=[0-9]{10}$)|0)/, "");
  if (!/^[1-9][0-9]{9}$/.test(national)) return null;
  // Ten digits starting 6-9 are mobiles; the rest are landlines, dialled with 0.
  return /^[6-9]/.test(national) ? national : `0${national}`;
}

export const reportableFacilityTypeSchema = z.enum([
  "GOVERNMENT",
  "PRIVATE",
  "TRUST",
]);
export type ReportableFacilityType = z.infer<
  typeof reportableFacilityTypeSchema
>;

export const facilityReportBodySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("PHONE"),
    phone: z
      .string()
      .max(24)
      .transform((value, ctx) => {
        const phone = normalizeIndianPhone(value);
        if (phone) return phone;
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter a valid Indian phone number with area code.",
        });
        return z.NEVER;
      }),
  }),
  z.object({
    kind: z.literal("TYPE"),
    facilityType: reportableFacilityTypeSchema,
  }),
  z.object({
    kind: z.literal("OTHER"),
    note: z.string().trim().min(5).max(500),
  }),
]);
export type FacilityReportBody = z.infer<typeof facilityReportBodySchema>;
export type FacilityReportKind = FacilityReportBody["kind"];

export const facilityReportResponseSchema = createApiResponseSchema(
  z.object({ received: z.literal(true) }),
);
