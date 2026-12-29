import { z } from "zod";
import {
  booleanQuerySchema,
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

export const facilityFilterChipSchema = z.enum([
  "emergency",
  "icu",
  "blood",
  "delivery",
  "sick_child",
  "dialysis",
]);
export type FacilityFilterChip = z.infer<typeof facilityFilterChipSchema>;

export const facilityTypeSchema = z.enum([
  "GOVERNMENT",
  "PRIVATE",
  "TRUST",
  "COMMUNITY_HEALTH_CENTER",
  "AIIMS_TERTIARY",
  "BLOOD_BANK_STANDALONE",
]);
export type FacilityTypeValue = z.infer<typeof facilityTypeSchema>;

export const facilitySortSchema = z.enum([
  "relevance",
  "distance",
  "verified",
  "beds",
]);
export type FacilitySort = z.infer<typeof facilitySortSchema>;

export const facilityFiltersCsvSchema = z.preprocess((value) => {
  if (Array.isArray(value)) {
    return value
      .flatMap((item) => (typeof item === "string" ? item.split(",") : []))
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    return trimmed
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return [];
}, z.array(facilityFilterChipSchema).max(6));

export const facilitiesQuerySchema = z
  .object({
    q: optionalTrimmedString(100),
    lat: indiaLatSchema.optional(),
    lng: indiaLngSchema.optional(),
    radiusKm: radiusKmQuerySchema.optional(),
    state: optionalTrimmedString(60),
    district: optionalTrimmedString(80),
    cellId: z.preprocess(
      (v) => (v === "" ? undefined : v),
      cellIdSchema.optional(),
    ),
    filters: facilityFiltersCsvSchema.default([]),
    facilityType: z.preprocess(
      (v) => (v === "" ? undefined : v),
      facilityTypeSchema.optional(),
    ),
    ayushmanOnly: booleanQuerySchema.default(false),
    verifiedOnly: booleanQuerySchema.default(false),
    sort: z.preprocess(
      (v) => (v === "" ? undefined : v),
      facilitySortSchema.optional(),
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
        message: "Both lat and lng are required for geolocation search.",
      });
    }
  });

export type FacilitiesQuery = z.infer<typeof facilitiesQuerySchema>;

export const facilityIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{3,80}$/, "Invalid facility ID or slug."),
});

export const facilityCapabilitiesSchema = z.object({
  hasEmergency: z.boolean(),
  hasIcu: z.boolean(),
  hasBloodBank: z.boolean(),
  hasDelivery: z.boolean(),
  hasPediatrics: z.boolean(),
  hasDialysis: z.boolean(),
  is24x7: z.boolean(),
});

export const facilitySummarySchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  nameHi: z.string().min(1),
  /** Null when the source does not say who runs the hospital. */
  facilityType: facilityTypeSchema.nullable(),
  addressEn: z.string().min(1),
  addressHi: z.string().min(1),
  city: z.string().min(1),
  district: z.string().min(1),
  state: z.string().min(1),
  /** Empty when the source has no PIN code for the hospital. */
  pincode: z.union([z.literal(""), z.string().length(6)]),
  latitude: z.number().finite(),
  longitude: z.number().finite(),
  /** True when the coordinates are only the centre of the PIN code area. */
  locationApproximate: z.boolean(),
  /** Null without a search origin, and always null for approximate locations. */
  distanceKm: z.number().nonnegative().nullable(),
  phone: z.string().min(1).nullable(),
  emergencyPhone: z.string().nullable(),
  isVerified: z.boolean(),
  ayushmanEmpaneled: z.boolean(),
  capabilities: facilityCapabilitiesSchema,
  schemes: z.array(z.string()),
  specialties: z.array(z.string()),
  /** 0 means the source gave no number, not that the hospital has no beds. */
  totalBeds: z.number().int().nonnegative(),
  icuBeds: z.number().int().nonnegative(),
  source: z.string().min(1),
  lastVerifiedAt: z.string().datetime().nullable(),
});
export type FacilitySummary = z.infer<typeof facilitySummarySchema>;

export const facilitiesDataSchema = z.object({
  items: z.array(facilitySummarySchema),
  appliedCellId: z.string().nullable(),
});

export const facilitiesResponseSchema = createApiResponseSchema(facilitiesDataSchema);

export const facilityBloodStockPreviewSchema = z.object({
  bloodCentreId: z.string().min(1),
  bloodCentreName: z.string().min(1),
  bloodCentreNameHi: z.string().min(1),
  bloodGroup: z.enum([
    "A_POS",
    "A_NEG",
    "B_POS",
    "B_NEG",
    "AB_POS",
    "AB_NEG",
    "O_POS",
    "O_NEG",
  ]),
  label: z.string().min(2).max(3),
  component: z.enum(["WHOLE_BLOOD", "PRBC", "PLATELETS", "PLASMA"]),
  componentSubtype: z.string().nullable(),
  unitsAvailable: z.number().int().nonnegative(),
  status: z.enum(["AVAILABLE", "LOW", "CRITICAL", "UNAVAILABLE"]),
  source: z.string().min(1),
  lastUpdatedAt: z.string().datetime(),
});

export const facilityDoctorPreviewSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(1),
  fullNameHi: z.string().nullable(),
  specialty: z.string().min(1),
  specialtyHi: z.string().nullable(),
  registrationNumber: z.string().min(1),
  councilCode: z.string().min(1),
  verificationStatus: z.enum([
    "VERIFIED",
    "PENDING",
    "SUSPENDED",
    "REVOKED",
    "UNVERIFIED",
  ]),
  roleEn: z.string().nullable(),
  roleHi: z.string().nullable(),
});

export const nearbyFacilitySchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  nameHi: z.string().min(1),
  distanceKm: z.number().nonnegative(),
  isVerified: z.boolean(),
  hasBloodBank: z.boolean(),
  hasEmergency: z.boolean(),
});

export const facilityDetailDataSchema = z.object({
  facility: facilitySummarySchema.extend({
    hfrId: z.string().nullable(),
    taglineEn: z.string().nullable(),
    taglineHi: z.string().nullable(),
    website: z.string().nullable(),
    abdmIntegrated: z.boolean(),
    ventilators: z.number().int().nonnegative(),
    rating: z.number().min(0).max(5).nullable(),
    provenance: z.object({
      source: z.string().min(1),
      sourceDatasetId: z.string().nullable(),
      license: z.string().min(1),
      ingestedAt: z.string().datetime(),
    }),
  }),
  bloodInventory: z.array(facilityBloodStockPreviewSchema),
  doctors: z.array(facilityDoctorPreviewSchema),
  nearbyFacilities: z.array(nearbyFacilitySchema),
});

export const facilityDetailResponseSchema = createApiResponseSchema(
  facilityDetailDataSchema,
);
