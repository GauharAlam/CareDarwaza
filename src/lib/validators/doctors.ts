import { z } from "zod";
import {
  booleanQuerySchema,
  createApiResponseSchema,
  langSchema,
  limitQuerySchema,
  optionalTrimmedString,
  pageQuerySchema,
} from "./common";

export const verificationStatusSchema = z.enum([
  "VERIFIED",
  "PENDING",
  "SUSPENDED",
  "REVOKED",
  "UNVERIFIED",
]);
export type VerificationStatusValue = z.infer<typeof verificationStatusSchema>;

export const registrationNumberSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[a-zA-Z0-9/-]+$/, "Registration number may only contain letters, digits, '/', or '-'.");

export const doctorsQuerySchema = z.object({
  q: optionalTrimmedString(100),
  regNo: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    registrationNumberSchema.optional(),
  ),
  council: optionalTrimmedString(20),
  specialty: optionalTrimmedString(60),
  city: optionalTrimmedString(60),
  state: optionalTrimmedString(60),
  district: optionalTrimmedString(80),
  verifiedOnly: booleanQuerySchema.default(false),
  page: pageQuerySchema,
  limit: limitQuerySchema,
  lang: langSchema,
});

export type DoctorsQuery = z.infer<typeof doctorsQuerySchema>;

export const doctorAffiliationSchema = z.object({
  facilityId: z.string().min(1),
  facilitySlug: z.string().min(1),
  facilityName: z.string().min(1),
  facilityNameHi: z.string().min(1),
  roleEn: z.string().nullable(),
  roleHi: z.string().nullable(),
});

export const doctorItemSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(1),
  fullNameHi: z.string().nullable(),
  registrationNumber: z.string().min(1),
  councilCode: z.string().min(1),
  councilNameEn: z.string().min(1),
  councilNameHi: z.string().min(1),
  registrationYear: z.number().int().min(1940).max(2100).nullable(),
  qualifications: z.array(z.string()),
  specialty: z.string().min(1),
  specialtyHi: z.string().nullable(),
  verificationStatus: verificationStatusSchema,
  hprLinked: z.boolean(),
  city: z.string().min(1),
  district: z.string().min(1),
  state: z.string().min(1),
  affiliation: doctorAffiliationSchema.nullable(),
  source: z.string().min(1),
  lastVerifiedAt: z.string().datetime().nullable(),
});
export type DoctorItem = z.infer<typeof doctorItemSchema>;

export const doctorsDataSchema = z.object({
  items: z.array(doctorItemSchema),
});

export const doctorsResponseSchema = createApiResponseSchema(doctorsDataSchema);
