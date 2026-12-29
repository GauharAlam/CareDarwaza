import { z } from "zod";
import { INDIA_BOUNDS, parseCellId } from "@/lib/geo/grid";

export const langSchema = z.enum(["en", "hi"]).default("en");
export type Lang = z.infer<typeof langSchema>;

export const dataSourceSchema = z.enum([
  "redis",
  "postgres",
  "eraktkosh",
  "nmc",
  "abdm_hpr",
  "demo",
]);
export type DataSource = z.infer<typeof dataSourceSchema>;

export const fallbackReasonSchema = z.enum([
  "REDIS_TIMEOUT",
  "REDIS_ERROR",
  "PROVIDER_TIMEOUT",
  "PROVIDER_ERROR",
  "PROVIDER_CIRCUIT_OPEN",
  "PROVIDER_UNCONFIGURED",
]);
export type FallbackReason = z.infer<typeof fallbackReasonSchema>;

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(50),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type PaginationMeta = z.infer<typeof paginationMetaSchema>;

export const apiMetaSchema = z.object({
  requestId: z.string().min(1),
  timestamp: z.string().datetime(),
  source: dataSourceSchema,
  degraded: z.boolean(),
  fallbackReason: fallbackReasonSchema.optional(),
  cacheTtlSeconds: z.number().int().min(0).optional(),
  lastSyncedAt: z.string().datetime().nullable().optional(),
  pagination: paginationMetaSchema.optional(),
});
export type ApiMeta = z.infer<typeof apiMetaSchema>;

export const apiErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "RATE_LIMITED",
  "DATABASE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string().min(1),
  messageHi: z.string().min(1),
  details: z.record(z.string(), z.array(z.string())).optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export function createApiResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    data: dataSchema.nullable(),
    meta: apiMetaSchema,
    error: apiErrorSchema.nullable(),
  });
}

export const indiaLatSchema = z.coerce
  .number()
  .finite()
  .min(INDIA_BOUNDS.minLat, {
    message: `Latitude must be within India (${INDIA_BOUNDS.minLat} to ${INDIA_BOUNDS.maxLat}).`,
  })
  .max(INDIA_BOUNDS.maxLat, {
    message: `Latitude must be within India (${INDIA_BOUNDS.minLat} to ${INDIA_BOUNDS.maxLat}).`,
  });

export const indiaLngSchema = z.coerce
  .number()
  .finite()
  .min(INDIA_BOUNDS.minLng, {
    message: `Longitude must be within India (${INDIA_BOUNDS.minLng} to ${INDIA_BOUNDS.maxLng}).`,
  })
  .max(INDIA_BOUNDS.maxLng, {
    message: `Longitude must be within India (${INDIA_BOUNDS.minLng} to ${INDIA_BOUNDS.maxLng}).`,
  });

export const cellIdSchema = z
  .string()
  .trim()
  .regex(/^g25_-?\d{1,3}_-?\d{1,3}$/, "Invalid 25 km grid cell ID format.")
  .refine((value) => parseCellId(value) !== null, {
    message: "Grid cell ID falls outside India bounds.",
  });

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit Indian PIN code.");

export function booleanQueryDefault(defaultValue: boolean) {
  return z.preprocess((value) => {
    if (value === undefined) return defaultValue;
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const normalized = value.trim().toLowerCase();
      if (normalized === "") return defaultValue;
      if (normalized === "true" || normalized === "1") return true;
      if (normalized === "false" || normalized === "0") return false;
    }
    return value;
  }, z.boolean());
}

export const booleanQuerySchema = booleanQueryDefault(false);

export const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .trim()
      .min(1)
      .max(maxLength)
      .refine((v) => !/[\u0000-\u001f\u007f]/.test(v), {
        message: "Input contains invalid control characters.",
      })
      .optional(),
  );

export const pageQuerySchema = z.coerce.number().int().min(1).max(500).default(1);
export const limitQuerySchema = z.coerce.number().int().min(1).max(50).default(20);
export const radiusKmQuerySchema = z.coerce.number().finite().min(1).max(250);
