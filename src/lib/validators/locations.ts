import { z } from "zod";
import {
  booleanQueryDefault,
  createApiResponseSchema,
  langSchema,
  optionalTrimmedString,
} from "./common";

export const locationsQuerySchema = z.object({
  state: optionalTrimmedString(60),
  q: optionalTrimmedString(60),
  includeCounts: booleanQueryDefault(true),
  lang: langSchema,
});

export type LocationsQuery = z.infer<typeof locationsQuerySchema>;

export const stateItemSchema = z.object({
  code: z.string().min(2).max(10),
  nameEn: z.string().min(1),
  nameHi: z.string().min(1),
  isUnionTerritory: z.boolean(),
  bbox: z.object({
    minLat: z.number().finite(),
    maxLat: z.number().finite(),
    minLng: z.number().finite(),
    maxLng: z.number().finite(),
  }),
  center: z.object({
    lat: z.number().finite(),
    lng: z.number().finite(),
  }),
  facilityCount: z.number().int().nonnegative().optional(),
  bloodBankCount: z.number().int().nonnegative().optional(),
});
export type StateItem = z.infer<typeof stateItemSchema>;

export const districtItemSchema = z.object({
  code: z.string().min(1),
  stateCode: z.string().min(2).max(10),
  nameEn: z.string().min(1),
  nameHi: z.string().min(1),
  center: z.object({
    lat: z.number().finite(),
    lng: z.number().finite(),
  }),
  facilityCount: z.number().int().nonnegative().optional(),
  bloodBankCount: z.number().int().nonnegative().optional(),
});
export type DistrictItem = z.infer<typeof districtItemSchema>;

export const locationsDataSchema = z.object({
  states: z.array(stateItemSchema),
  districts: z.array(districtItemSchema),
});

export const locationsResponseSchema = createApiResponseSchema(locationsDataSchema);
