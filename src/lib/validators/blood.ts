import { z } from "zod";
import {
  booleanQueryDefault,
  cellIdSchema,
  createApiResponseSchema,
  indiaLatSchema,
  indiaLngSchema,
  langSchema,
  limitQuerySchema,
  optionalTrimmedString,
  pageQuerySchema,
  radiusKmQuerySchema,
} from "./common";

export const bloodGroupEnumSchema = z.enum([
  "A_POS",
  "A_NEG",
  "B_POS",
  "B_NEG",
  "AB_POS",
  "AB_NEG",
  "O_POS",
  "O_NEG",
]);
export type BloodGroupEnum = z.infer<typeof bloodGroupEnumSchema>;

const BLOOD_GROUP_ALIAS_MAP: Record<string, BloodGroupEnum> = {
  "A+": "A_POS",
  "A-": "A_NEG",
  "B+": "B_POS",
  "B-": "B_NEG",
  "AB+": "AB_POS",
  "AB-": "AB_NEG",
  "O+": "O_POS",
  "O-": "O_NEG",
  A_POS: "A_POS",
  A_NEG: "A_NEG",
  B_POS: "B_POS",
  B_NEG: "B_NEG",
  AB_POS: "AB_POS",
  AB_NEG: "AB_NEG",
  O_POS: "O_POS",
  O_NEG: "O_NEG",
};

export const BLOOD_GROUP_LABELS: Record<BloodGroupEnum, string> = {
  A_POS: "A+",
  A_NEG: "A-",
  B_POS: "B+",
  B_NEG: "B-",
  AB_POS: "AB+",
  AB_NEG: "AB-",
  O_POS: "O+",
  O_NEG: "O-",
};

export const bloodGroupInputSchema = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim().toUpperCase().replace(/\s+/g, "+");
  if (trimmed === "") return undefined;
  return BLOOD_GROUP_ALIAS_MAP[trimmed] ?? value;
}, bloodGroupEnumSchema);

export const bloodComponentEnumSchema = z.enum([
  "WHOLE_BLOOD",
  "PRBC",
  "PLATELETS",
  "PLASMA",
]);
export type BloodComponentEnum = z.infer<typeof bloodComponentEnumSchema>;

const COMPONENT_ALIAS_MAP: Record<string, BloodComponentEnum> = {
  WHOLE_BLOOD: "WHOLE_BLOOD",
  "WHOLE BLOOD": "WHOLE_BLOOD",
  WB: "WHOLE_BLOOD",
  PRBC: "PRBC",
  RBC: "PRBC",
  "PACKED RED CELLS": "PRBC",
  PLATELETS: "PLATELETS",
  PLT: "PLATELETS",
  RDP: "PLATELETS",
  SDP: "PLATELETS",
  PLASMA: "PLASMA",
  FFP: "PLASMA",
  "FRESH FROZEN PLASMA": "PLASMA",
};

export const bloodComponentInputSchema = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim().toUpperCase();
  if (trimmed === "") return undefined;
  return COMPONENT_ALIAS_MAP[trimmed] ?? value;
}, bloodComponentEnumSchema);

export const stockStatusEnumSchema = z.enum([
  "AVAILABLE",
  "LOW",
  "CRITICAL",
  "UNAVAILABLE",
]);

export const bloodSortSchema = z.enum(["units", "distance", "freshness"]);

export const bloodQuerySchema = z
  .object({
    group: z.preprocess(
      (v) => (v === "" ? undefined : v),
      bloodGroupInputSchema.optional(),
    ),
    component: z.preprocess(
      (v) => (v === "" ? undefined : v),
      bloodComponentInputSchema.optional(),
    ),
    inStockOnly: booleanQueryDefault(true),
    q: optionalTrimmedString(100),
    state: optionalTrimmedString(60),
    district: optionalTrimmedString(80),
    cellId: z.preprocess(
      (v) => (v === "" ? undefined : v),
      cellIdSchema.optional(),
    ),
    lat: indiaLatSchema.optional(),
    lng: indiaLngSchema.optional(),
    radiusKm: radiusKmQuerySchema.default(50),
    sort: z.preprocess(
      (v) => (v === "" ? undefined : v),
      bloodSortSchema.optional(),
    ),
    page: pageQuerySchema,
    limit: limitQuerySchema,
    lang: langSchema,
  })
  .superRefine((query, ctx) => {
    const hasLat = query.lat !== undefined;
    const hasLng = query.lng !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasLat ? "lng" : "lat"],
        message: "Both lat and lng are required for geolocation blood search.",
      });
    }
  });

export type BloodQuery = z.infer<typeof bloodQuerySchema>;

export const bloodStockItemSchema = z.object({
  inventoryId: z.string().min(1),
  bloodCentreId: z.string().min(1),
  bloodCentreSlug: z.string().min(1),
  facilityId: z.string().nullable(),
  facilitySlug: z.string().nullable(),
  name: z.string().min(1),
  nameHi: z.string().min(1),
  category: z.enum([
    "GOVERNMENT",
    "PRIVATE",
    "RED_CROSS",
    "CHARITABLE",
    "HOSPITAL_ATTACHED",
  ]),
  city: z.string().min(1),
  district: z.string().min(1),
  state: z.string().min(1),
  pincode: z.string().min(6).max(6),
  phone: z.string().min(1),
  emergencyPhone: z.string().nullable(),
  latitude: z.number().finite(),
  longitude: z.number().finite(),
  distanceKm: z.number().nonnegative().nullable(),
  is24x7: z.boolean(),
  isVerified: z.boolean(),
  bloodGroup: bloodGroupEnumSchema,
  bloodGroupLabel: z.string().min(2).max(3),
  component: bloodComponentEnumSchema,
  componentSubtype: z.string().nullable(),
  unitsAvailable: z.number().int().nonnegative(),
  status: stockStatusEnumSchema,
  isStale: z.boolean(),
  source: z.string().min(1),
  lastUpdatedAt: z.string().datetime(),
});
export type BloodStockItem = z.infer<typeof bloodStockItemSchema>;

export const bloodDataSchema = z.object({
  items: z.array(bloodStockItemSchema),
  summary: z.object({
    totalCentres: z.number().int().nonnegative(),
    totalUnits: z.number().int().nonnegative(),
    newestUpdateAt: z.string().datetime().nullable(),
    staleCount: z.number().int().nonnegative(),
  }),
});

export const bloodResponseSchema = createApiResponseSchema(bloodDataSchema);
