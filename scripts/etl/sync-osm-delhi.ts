import { PrismaClient } from "@prisma/client";
import { loadEnvLocalIfMissing } from "../load-env";
import { applyApprovedReports } from "./approved-reports";
import type { NormalizedRow } from "./datagov-transform";
import {
  dropDuplicateRows,
  transformOsmElement,
  type OsmElement,
} from "./osm-transform";
import { loadPincodeCentroids } from "./pincode-centroids";
import { upsertFacilities } from "./upsert-facilities";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
const DELHI_HOSPITALS_QUERY = `[out:json][timeout:50];
area["ISO3166-2"="IN-DL"]->.delhi;
nwr["amenity"="hospital"]["name"](area.delhi);
out center tags;`;
const CHUNK_SIZE = 500;
/** Far fewer than this means Overpass answered with a partial result. */
const MIN_EXPECTED = 300;

/**
 * Imports Delhi's hospitals from OpenStreetMap (ODbL), because the data.gov.in
 * directory has no hospital in Delhi at all. The site must credit
 * "© OpenStreetMap contributors" wherever these rows are shown.
 */
async function main(): Promise<void> {
  loadEnvLocalIfMissing();
  const dryRun = process.argv.includes("--dry-run");
  const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!dryRun && !databaseUrl) {
    console.error("DATABASE_URL is required unless --dry-run is specified.");
    process.exit(1);
  }

  const response = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: { "User-Agent": "hospital-directory-import/1.0" },
    body: new URLSearchParams({ data: DELHI_HOSPITALS_QUERY }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`OVERPASS_HTTP_${response.status}`);
  const { elements = [] } = (await response.json()) as { elements?: OsmElement[] };

  const pincodes = loadPincodeCentroids();
  const valid = elements
    .map((element) => transformOsmElement(element, pincodes))
    .filter((row): row is NormalizedRow => row !== null);
  const rows = dropDuplicateRows(valid);
  if (rows.length < MIN_EXPECTED) throw new Error("OVERPASS_INCOMPLETE");

  if (!dryRun) {
    const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    try {
      for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        await upsertFacilities(prisma, rows.slice(i, i + CHUNK_SIZE), {
          name: "OpenStreetMap contributors",
          datasetId: "overpass:IN-DL:amenity=hospital",
          license: "ODbL-1.0",
        });
      }
      await applyApprovedReports(prisma);
    } finally {
      await prisma.$disconnect();
    }
  }

  console.info(
    JSON.stringify({
      status: "ok",
      dryRun,
      read: elements.length,
      skipped: elements.length - valid.length,
      duplicates: valid.length - rows.length,
      imported: rows.length,
      withPhone: rows.filter((row) => row.phone).length,
      withPincode: rows.filter((row) => row.pincode).length,
      districtKnown: rows.filter((row) => row.district !== "Delhi").length,
    }),
  );
}

main().catch((err: unknown) => {
  console.error(
    `sync-osm-delhi failed (${err instanceof Error ? err.message : "UnknownError"})`,
  );
  process.exit(1);
});
