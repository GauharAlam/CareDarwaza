import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import type { FacilityReportBody } from "@/lib/validators";
import { getPrismaClient } from "@/server/db/prisma";
import {
  DatabaseUnavailableError,
  isDatabaseUnavailableError,
} from "./demoFallback";

/** Stops one hospital from being flooded before anyone reviews its reports. */
const MAX_PENDING_PER_FACILITY = 20;

export type CreateReportResult = "created" | "not_found" | "too_many_pending";

/**
 * Stores a visitor's correction for review. It never changes the hospital
 * itself, and nothing about the sender is stored.
 */
export async function createFacilityReport(
  idOrSlug: string,
  report: FacilityReportBody,
): Promise<CreateReportResult> {
  const prisma = getPrismaClient();
  // No demo fallback: pretending to save a report would be a lie.
  if (!prisma) throw new DatabaseUnavailableError();

  const suggestedValue =
    report.kind === "PHONE"
      ? report.phone
      : report.kind === "TYPE"
        ? report.facilityType
        : null;
  const note = report.kind === "OTHER" ? report.note : null;

  try {
    const facilities = await prisma.$queryRaw<
      Array<{ id: string; pending: number }>
    >(Prisma.sql`
      SELECT f.id, (
        SELECT COUNT(*)::int FROM facility_reports r
        WHERE r.facility_id = f.id AND r.status = 'PENDING'
      ) AS pending
      FROM facilities f
      WHERE f.id = ${idOrSlug} OR LOWER(f.slug) = ${idOrSlug.toLowerCase()}
      LIMIT 1
    `);
    const facility = facilities[0];
    if (!facility) return "not_found";
    if (Number(facility.pending) >= MAX_PENDING_PER_FACILITY) {
      return "too_many_pending";
    }

    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO facility_reports (id, facility_id, kind, suggested_value, note)
      VALUES (
        ${`rep_${crypto.randomBytes(8).toString("hex")}`}, ${facility.id},
        ${report.kind}::"FacilityReportKind", ${suggestedValue}, ${note}
      )
    `);
    return "created";
  } catch (error) {
    if (isDatabaseUnavailableError(error)) throw new DatabaseUnavailableError();
    throw error;
  }
}
