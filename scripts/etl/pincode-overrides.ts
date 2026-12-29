import { Prisma, type PrismaClient } from "@prisma/client";
import type { PincodeCentroid } from "./pincode-centroids";

/** Moves approximate hospitals whose PIN code centre was wrong. */
export async function applyPincodeOverrides(
  prisma: PrismaClient,
  overrides: ReadonlyMap<string, PincodeCentroid>,
): Promise<number> {
  if (overrides.size === 0) return 0;
  return prisma.$executeRaw(Prisma.sql`
    UPDATE "facilities" f
    SET "latitude" = v.lat, "longitude" = v.lng, "updated_at" = NOW()
    FROM (VALUES ${Prisma.join(
      [...overrides].map(
        ([pincode, c]) => Prisma.sql`(
          ${pincode}::text, ${c.lat}::double precision, ${c.lng}::double precision
        )`,
      ),
    )}) AS v(pincode, lat, lng)
    WHERE f."pincode" = v.pincode AND f."location_approximate"
  `);
}
