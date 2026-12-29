import { Prisma, PrismaClient } from "@prisma/client";
import { loadEnvLocalIfMissing } from "../load-env";
import { applyApprovedReports } from "./approved-reports";
import { fetchNinRecords, NIN_RESOURCE_ID } from "./nin-source";
import {
  districtLookup,
  matchPlaces,
  transformNinRecords,
  type NinRow,
} from "./nin-transform";
import { applyPincodeOverrides } from "./pincode-overrides";
import { loadPincodeCentroids } from "./pincode-centroids";
import { upsertFacilities } from "./upsert-facilities";

const CHUNK_SIZE = 500;
/** Far fewer than this means the source answered with a partial result. */
const MIN_EXPECTED = 150_000;

function chunks<T>(items: ReadonlyArray<T>): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    out.push(items.slice(i, i + CHUNK_SIZE));
  }
  return out;
}

/** Fills in what a hospital is missing. Nothing it already has is replaced. */
async function enrichExisting(
  prisma: PrismaClient,
  matches: ReadonlyMap<string, NinRow>,
): Promise<void> {
  for (const chunk of chunks([...matches])) {
    await prisma.$executeRaw(Prisma.sql`
      UPDATE "facilities" f
      SET
        "latitude" = CASE WHEN f."location_approximate" AND NOT v.approximate THEN v.lat ELSE f."latitude" END,
        "longitude" = CASE WHEN f."location_approximate" AND NOT v.approximate THEN v.lng ELSE f."longitude" END,
        "location_approximate" = f."location_approximate" AND v.approximate,
        "phone" = COALESCE(f."phone", v.phone),
        "facility_type" = COALESCE(f."facility_type", v.facility_type::"FacilityType"),
        "address_en" = CASE WHEN f."address_en" = f."city" THEN v.address ELSE f."address_en" END,
        "address_hi" = CASE WHEN f."address_hi" = f."city" THEN v.address ELSE f."address_hi" END,
        "pincode" = CASE WHEN f."pincode" = '' THEN v.pincode ELSE f."pincode" END,
        "source" = CASE WHEN f."id" LIKE 'fac\\_osm\\_%'
          THEN 'data.gov.in and OpenStreetMap contributors' ELSE f."source" END,
        "license" = CASE WHEN f."id" LIKE 'fac\\_osm\\_%'
          THEN 'GODL-India, ODbL-1.0' ELSE f."license" END,
        "updated_at" = NOW()
      FROM (VALUES ${Prisma.join(
        chunk.map(
          ([id, r]) => Prisma.sql`(
            ${id}::text, ${r.latitude}::double precision, ${r.longitude}::double precision,
            ${r.locationApproximate}::boolean, ${r.phone}::text, ${r.facilityType}::text,
            ${r.addressEn}::text, ${r.pincode}::text
          )`,
        ),
      )}) AS v(id, lat, lng, approximate, phone, facility_type, address, pincode)
      WHERE f."id" = v.id
    `);
  }
}

/**
 * Adds public hospitals and health centres from the NIN list on data.gov.in.
 * Run it after `sync:osm`, so it can see every hospital the site already has.
 */
async function main(): Promise<void> {
  loadEnvLocalIfMissing();
  const dryRun = process.argv.includes("--dry-run");
  const apiKey = process.env.DATA_GOV_IN_API_KEY?.trim();
  const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!apiKey || !databaseUrl) {
    console.error("DATA_GOV_IN_API_KEY and DATABASE_URL are required.");
    process.exit(1);
  }

  const records = await fetchNinRecords(apiKey);
  if (records.length < MIN_EXPECTED) throw new Error("NIN_INCOMPLETE");

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    const existing = await prisma.facility.findMany({
      where: { NOT: { id: { startsWith: "fac_nin_" } } },
      select: {
        id: true,
        name: true,
        facilityType: true,
        city: true,
        district: true,
        state: true,
        pincode: true,
        latitude: true,
        longitude: true,
        locationApproximate: true,
      },
      orderBy: { id: "asc" },
    });
    const { rows, pincodeOverrides, skipped } = transformNinRecords(
      records,
      loadPincodeCentroids(),
      districtLookup(existing),
      existing.filter((facility) => facility.id.startsWith("fac_osm_")),
    );
    const moved = existing.map((facility) => {
      const centre = facility.locationApproximate && pincodeOverrides.get(facility.pincode);
      return centre
        ? { ...facility, latitude: centre.lat, longitude: centre.lng }
        : facility;
    });
    const { same, covered, added } = matchPlaces(moved, rows);

    let removed = 0;
    if (!dryRun) {
      await applyPincodeOverrides(prisma, pincodeOverrides);
      await enrichExisting(prisma, same);
      for (const chunk of chunks(added)) {
        await upsertFacilities(prisma, chunk, {
          name: "data.gov.in",
          datasetId: NIN_RESOURCE_ID,
          license: "GODL-India",
        });
      }
      // Entries that left the list, or that now belong to another hospital.
      // Ones with visitor reports stay, so no report is lost.
      const keep = added.map((row) => row.id);
      removed = await prisma.$executeRaw(Prisma.sql`
        DELETE FROM "facilities" f
        WHERE f."id" LIKE 'fac\\_nin\\_%'
          AND NOT (f."id" = ANY(${keep}))
          AND NOT EXISTS (
            SELECT 1 FROM "facility_reports" r WHERE r."facility_id" = f."id"
          )
      `);
      await applyApprovedReports(prisma);
    }

    console.info(
      JSON.stringify({
        status: "ok",
        dryRun,
        read: records.length,
        usable: rows.length,
        skipped,
        pincodeCentresCorrected: pincodeOverrides.size,
        matchedExisting: same.size,
        alreadyCovered: covered.length,
        added: added.length,
        addedApproximate: added.filter((row) => row.locationApproximate).length,
        addedWithPhone: added.filter((row) => row.phone).length,
        removed,
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(
    `sync-nin failed (${err instanceof Error ? err.message.slice(0, 200) : "UnknownError"})`,
  );
  process.exit(1);
});
