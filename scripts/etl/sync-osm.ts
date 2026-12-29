import { Prisma, PrismaClient } from "@prisma/client";
import { loadEnvLocalIfMissing } from "../load-env";
import { applyApprovedReports } from "./approved-reports";
import type { NormalizedRow } from "./datagov-transform";
import { addRegions, fetchOsmElements } from "./osm-source";
import {
  dropDuplicateRows,
  findPincodeOverrides,
  matchExisting,
  transformOsmHospital,
} from "./osm-transform";
import { loadPincodeCentroids } from "./pincode-centroids";
import { upsertFacilities } from "./upsert-facilities";
import { applyWebsitePhones } from "./website-phones";

const CHUNK_SIZE = 500;
/** Far fewer than this means the source answered with a partial result. */
const MIN_EXPECTED = 40_000;

function chunks<T>(items: ReadonlyArray<T>): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    out.push(items.slice(i, i + CHUNK_SIZE));
  }
  return out;
}

/**
 * Adds what OpenStreetMap knows to hospitals from the government list: an exact
 * position when there was none, and a phone, website or bed count when missing.
 */
async function enrichExisting(
  prisma: PrismaClient,
  matches: ReadonlyMap<string, NormalizedRow>,
): Promise<void> {
  for (const chunk of chunks([...matches])) {
    await prisma.$executeRaw(Prisma.sql`
      UPDATE "facilities" f
      SET
        "latitude" = CASE WHEN f."location_approximate" THEN v.lat ELSE f."latitude" END,
        "longitude" = CASE WHEN f."location_approximate" THEN v.lng ELSE f."longitude" END,
        "location_approximate" = false,
        "phone" = COALESCE(f."phone", v.phone),
        "website" = COALESCE(f."website", v.website),
        "facility_type" = COALESCE(f."facility_type", v.facility_type::"FacilityType"),
        "has_emergency" = f."has_emergency" OR v.has_emergency,
        "total_beds" = GREATEST(f."total_beds", v.beds),
        "source" = 'data.gov.in and OpenStreetMap contributors',
        "license" = 'GODL-India, ODbL-1.0',
        "updated_at" = NOW()
      FROM (VALUES ${Prisma.join(
        chunk.map(
          ([id, r]) => Prisma.sql`(
            ${id}::text, ${r.latitude}::double precision, ${r.longitude}::double precision,
            ${r.phone}::text, ${r.website}::text, ${r.facilityType}::text,
            ${r.hasEmergency}::boolean, ${r.totalBeds}::int
          )`,
        ),
      )}) AS v(id, lat, lng, phone, website, facility_type, has_emergency, beds)
      WHERE f."id" = v.id
    `);
  }
}

/** Moves approximate hospitals whose PIN code centre was wrong. */
async function applyPincodeOverrides(
  prisma: PrismaClient,
  overrides: ReturnType<typeof findPincodeOverrides>,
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

/**
 * Imports hospitals for all of India from OpenStreetMap (ODbL). Run it after
 * every `sync:datagov`, which resets the government rows to their own values,
 * and run `sync:nin` after it.
 * The site must credit "© OpenStreetMap contributors".
 */
async function main(): Promise<void> {
  loadEnvLocalIfMissing();
  const dryRun = process.argv.includes("--dry-run");
  const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is required.");
    process.exit(1);
  }

  const basePincodes = loadPincodeCentroids();
  const hospitals = addRegions(await fetchOsmElements(), basePincodes);
  if (hospitals.length < MIN_EXPECTED) throw new Error("OSM_INCOMPLETE");

  const overrides = findPincodeOverrides(hospitals, basePincodes);
  const pincodes = new Map([...basePincodes, ...overrides]);
  const rows = dropDuplicateRows(
    hospitals
      .map((hospital) => transformOsmHospital(hospital, pincodes))
      .filter((row): row is NormalizedRow => row !== null),
  );

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    const existing = (
      await prisma.facility.findMany({
        // Only the hospital directory: `sync:nin` runs later and adapts to this.
        where: {
          AND: [
            { NOT: { id: { startsWith: "fac_osm_" } } },
            { NOT: { id: { startsWith: "fac_nin_" } } },
          ],
        },
        select: {
          id: true,
          name: true,
          pincode: true,
          latitude: true,
          longitude: true,
          locationApproximate: true,
        },
        orderBy: { id: "asc" },
      })
    ).map((facility) => {
      const moved = facility.locationApproximate && overrides.get(facility.pincode);
      return moved
        ? { ...facility, latitude: moved.lat, longitude: moved.lng }
        : facility;
    });
    const matches = matchExisting(existing, rows);
    const matchedIds = new Set([...matches.values()].map((row) => row.id));
    const added = rows.filter((row) => !matchedIds.has(row.id));

    let removed = 0;
    let websitePhones = 0;
    if (!dryRun) {
      await applyPincodeOverrides(prisma, overrides);
      await enrichExisting(prisma, matches);
      for (const chunk of chunks(added)) {
        await upsertFacilities(prisma, chunk, {
          name: "OpenStreetMap contributors",
          datasetId: "overpass:IN:amenity=hospital",
          license: "ODbL-1.0",
        });
      }
      // Entries that left the map, or that now belong to a government row.
      // Ones with visitor reports stay, so no report is lost.
      const keep = added.map((row) => row.id);
      removed = await prisma.$executeRaw(Prisma.sql`
        DELETE FROM "facilities" f
        WHERE f."id" LIKE 'fac\\_osm\\_%'
          AND NOT (f."id" = ANY(${keep}))
          AND NOT EXISTS (
            SELECT 1 FROM "facility_reports" r WHERE r."facility_id" = f."id"
          )
      `);
      websitePhones = await applyWebsitePhones(prisma);
      await applyApprovedReports(prisma);
    }

    console.info(
      JSON.stringify({
        status: "ok",
        dryRun,
        read: hospitals.length,
        usable: rows.length,
        pincodeCentresCorrected: overrides.size,
        matchedGovernmentRows: matches.size,
        added: added.length,
        addedWithPhone: added.filter((row) => row.phone).length,
        removed,
        websitePhones,
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(
    `sync-osm failed (${err instanceof Error ? err.message.slice(0, 200) : "UnknownError"})`,
  );
  process.exit(1);
});
