import { Prisma, type PrismaClient } from "@prisma/client";

/**
 * Writes approved visitor corrections onto the hospitals. Every import
 * overwrites hospitals with the source values, so it must run this afterwards.
 */
export async function applyApprovedReports(
  prisma: PrismaClient | Prisma.TransactionClient,
): Promise<number> {
  const latest = (kind: "PHONE" | "TYPE") => Prisma.sql`
    SELECT DISTINCT ON ("facility_id") "facility_id", "suggested_value"
    FROM "facility_reports"
    WHERE "status" = 'APPROVED'
      AND "kind" = ${kind}::"FacilityReportKind"
      AND "suggested_value" IS NOT NULL
    ORDER BY "facility_id", "reviewed_at" DESC
  `;

  const phones = await prisma.$executeRaw(Prisma.sql`
    UPDATE "facilities" f
    SET "phone" = r."suggested_value", "updated_at" = NOW()
    FROM (${latest("PHONE")}) r
    WHERE f."id" = r."facility_id"
      AND f."phone" IS DISTINCT FROM r."suggested_value"
  `);
  const types = await prisma.$executeRaw(Prisma.sql`
    UPDATE "facilities" f
    SET "facility_type" = r."suggested_value"::"FacilityType", "updated_at" = NOW()
    FROM (${latest("TYPE")}) r
    WHERE f."id" = r."facility_id"
      AND f."facility_type" IS DISTINCT FROM r."suggested_value"::"FacilityType"
  `);
  return Number(phones) + Number(types);
}
