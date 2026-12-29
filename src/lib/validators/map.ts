import { z } from "zod";
import { INDIA_BOUNDS } from "@/lib/geo/grid";
import {
  bloodComponentInputSchema,
  bloodGroupInputSchema,
} from "./blood";
import {
  booleanQueryDefault,
  createApiResponseSchema,
  indiaLatSchema,
  indiaLngSchema,
  langSchema,
  optionalTrimmedString,
} from "./common";
import { facilityFiltersCsvSchema } from "./facilities";

export const discoveryModeSchema = z.enum(["nearby", "blood", "doctor"]);
export type DiscoveryMode = z.infer<typeof discoveryModeSchema>;

export const mapGridQuerySchema = z
  .object({
    minLat: indiaLatSchema.default(INDIA_BOUNDS.minLat),
    maxLat: indiaLatSchema.default(INDIA_BOUNDS.maxLat),
    minLng: indiaLngSchema.default(INDIA_BOUNDS.minLng),
    maxLng: indiaLngSchema.default(INDIA_BOUNDS.maxLng),
    mode: discoveryModeSchema.default("nearby"),
    filters: facilityFiltersCsvSchema.default([]),
    group: z.preprocess(
      (v) => (v === "" ? undefined : v),
      bloodGroupInputSchema.optional(),
    ),
    component: z.preprocess(
      (v) => (v === "" ? undefined : v),
      bloodComponentInputSchema.optional(),
    ),
    inStockOnly: booleanQueryDefault(true),
    state: optionalTrimmedString(60),
    district: optionalTrimmedString(80),
    lang: langSchema,
  })
  .superRefine((query, ctx) => {
    if (query.minLat >= query.maxLat) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minLat"],
        message: "minLat must be strictly less than maxLat.",
      });
    }
    if (query.minLng >= query.maxLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minLng"],
        message: "minLng must be strictly less than maxLng.",
      });
    }
  });

export type MapGridQuery = z.infer<typeof mapGridQuerySchema>;

/**
 * Strict output schema guaranteeing raw hospital rows (names, addresses, phones,
 * individual facility IDs) can NEVER leak through GET /api/map/grid.
 */
export const mapGridCellSchema = z
  .object({
    cellId: z.string().regex(/^g25_-?\d{1,3}_-?\d{1,3}$/),
    centerLat: z.number().finite().min(INDIA_BOUNDS.minLat).max(INDIA_BOUNDS.maxLat),
    centerLng: z.number().finite().min(INDIA_BOUNDS.minLng).max(INDIA_BOUNDS.maxLng),
    primaryState: z.string().min(1),
    primaryDistrict: z.string().min(1),
    primaryDistrictHi: z.string().min(1),
    facilityCount: z.number().int().nonnegative(),
    verifiedCount: z.number().int().nonnegative(),
    emergencyCount: z.number().int().nonnegative(),
    bloodBankCount: z.number().int().nonnegative(),
    matchingBloodUnits: z.number().int().nonnegative().nullable(),
    isIsland: z.boolean(),
  })
  .strict();

export type MapGridCellDto = z.infer<typeof mapGridCellSchema>;

export const mapGridDataSchema = z
  .object({
    cellSizeKm: z.literal(25),
    bounds: z
      .object({
        minLat: z.number().finite(),
        maxLat: z.number().finite(),
        minLng: z.number().finite(),
        maxLng: z.number().finite(),
      })
      .strict(),
    cells: z.array(mapGridCellSchema).max(6000),
    maxFacilityCount: z.number().int().nonnegative(),
    totalCells: z.number().int().nonnegative(),
  })
  .strict();

export const mapGridResponseSchema = createApiResponseSchema(mapGridDataSchema);
