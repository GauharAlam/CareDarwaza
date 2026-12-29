import { z } from "zod";
import { createApiResponseSchema, langSchema } from "./common";

export const statsSummaryQuerySchema = z.object({
  lang: langSchema,
});
export type StatsSummaryQuery = z.infer<typeof statsSummaryQuerySchema>;

export const statsSummaryDataSchema = z.object({
  totalFacilities: z.number().int().nonnegative(),
  verifiedFacilities: z.number().int().nonnegative(),
  emergency24x7Count: z.number().int().nonnegative(),
  bloodCentreCount: z.number().int().nonnegative(),
  activeBloodUnits: z.number().int().nonnegative(),
  ayushmanEmpaneledCount: z.number().int().nonnegative(),
  verifiedDoctorsCount: z.number().int().nonnegative(),
  statesAndUtsCovered: z.number().int().nonnegative(),
  districtsCovered: z.number().int().nonnegative(),
  gridCellsCount: z.number().int().nonnegative(),
  /** False until a live provider or stored records exist: UI shows "Coming soon". */
  bloodSearchAvailable: z.boolean(),
  doctorSearchAvailable: z.boolean(),
  lastSyncedAt: z.string().datetime().nullable(),
});
export type StatsSummaryData = z.infer<typeof statsSummaryDataSchema>;

export const statsSummaryResponseSchema = createApiResponseSchema(
  statsSummaryDataSchema,
);
