import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  resolveLocation,
  transformRecord,
  type NormalizedRow,
} from "./datagov-transform";
import { loadPincodeCentroids } from "./pincode-centroids";

const PAGE_SIZE = 500;
const CHUNK_SIZE = 500;

function loadEnvLocalIfMissing(): void {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const rawVal = trimmed.slice(eqIdx + 1).trim();
    const val = rawVal.replace(/^["']|["']$/g, "");
    if (!(key in process.env) && val) {
      process.env[key] = val;
    }
  }
}

interface DataGovHospitalResponse {
  total?: number;
  count?: number;
  records?: Array<Record<string, unknown>>;
}

async function flushChunk(prisma: PrismaClient, rows: NormalizedRow[]): Promise<void> {
  if (rows.length === 0) return;

  const values = rows.map(
    (r) => Prisma.sql`(
      ${r.id}, ${r.slug}, ${r.hfrId}, ${r.name}, ${r.nameHi},
      ${r.facilityType}::"FacilityType", ${r.addressEn}, ${r.addressHi},
      ${r.city}, ${r.district}, ${r.state}, ${r.pincode},
      ${r.latitude}, ${r.longitude}, ${r.locationApproximate}, ${r.phone}, ${r.emergencyPhone}, ${r.website},
      ${r.hasEmergency}, ${r.hasIcu}, ${r.hasBloodBank}, ${r.hasDelivery},
      ${r.hasPediatrics}, ${r.hasDialysis}, ${r.is24x7}, ${r.ayushmanEmpaneled},
      ${r.totalBeds}, ${r.schemes}::text[], ${r.specialties}::text[],
      'data.gov.in', '98fa254e-c5f8-4910-a19b-4828939b477d',
      ${r.sourceRecordId}, 'GODL-India', NOW(), NOW()
    )`,
  );

  await prisma.$executeRaw(Prisma.sql`
    INSERT INTO "facilities" (
      "id", "slug", "hfr_id", "name", "name_hi", "facility_type",
      "address_en", "address_hi", "city", "district", "state", "pincode",
      "latitude", "longitude", "location_approximate",
      "phone", "emergency_phone", "website",
      "has_emergency", "has_icu", "has_blood_bank", "has_delivery",
      "has_pediatrics", "has_dialysis", "is_24x7", "ayushman_empaneled",
      "total_beds", "schemes", "specialties",
      "source", "source_dataset_id", "source_record_id", "license",
      "ingested_at", "updated_at"
    )
    VALUES ${Prisma.join(values)}
    ON CONFLICT ("id") DO UPDATE SET
      "name" = EXCLUDED."name",
      "name_hi" = EXCLUDED."name_hi",
      "facility_type" = EXCLUDED."facility_type",
      "address_en" = EXCLUDED."address_en",
      "address_hi" = EXCLUDED."address_hi",
      "city" = EXCLUDED."city",
      "district" = EXCLUDED."district",
      "state" = EXCLUDED."state",
      "pincode" = EXCLUDED."pincode",
      "latitude" = EXCLUDED."latitude",
      "longitude" = EXCLUDED."longitude",
      "location_approximate" = EXCLUDED."location_approximate",
      "phone" = EXCLUDED."phone",
      "emergency_phone" = EXCLUDED."emergency_phone",
      "website" = EXCLUDED."website",
      "has_emergency" = EXCLUDED."has_emergency",
      "has_icu" = EXCLUDED."has_icu",
      "has_blood_bank" = EXCLUDED."has_blood_bank",
      "has_delivery" = EXCLUDED."has_delivery",
      "has_pediatrics" = EXCLUDED."has_pediatrics",
      "has_dialysis" = EXCLUDED."has_dialysis",
      "is_24x7" = EXCLUDED."is_24x7",
      "ayushman_empaneled" = EXCLUDED."ayushman_empaneled",
      "total_beds" = EXCLUDED."total_beds",
      "schemes" = EXCLUDED."schemes",
      "specialties" = EXCLUDED."specialties",
      "updated_at" = NOW()
  `);
}

function getArgValue(prefix: string): string | undefined {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  loadEnvLocalIfMissing();

  const dryRun = process.argv.includes("--dry-run");
  const maxArg = getArgValue("--max-records=");
  const maxRecords = maxArg ? Number.parseInt(maxArg, 10) : Number.POSITIVE_INFINITY;
  const apiKey = process.env.DATA_GOV_IN_API_KEY?.trim();
  const resourceId =
    process.env.DATAGOV_HOSPITALS_RESOURCE_ID?.trim() ||
    "98fa254e-c5f8-4910-a19b-4828939b477d";

  if (!apiKey) {
    console.error("DATA_GOV_IN_API_KEY is required in environment or .env.local.");
    process.exit(1);
  }
  if (!dryRun && !process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required unless --dry-run is specified.");
    process.exit(1);
  }

  const pincodes = loadPincodeCentroids();
  const prisma = dryRun ? null : new PrismaClient();
  const seenKeys = new Set<string>();
  const seenSlugs = new Set<string>();
  const rejectCounts: Record<string, number> = {};
  const chunk: NormalizedRow[] = [];
  // Rows placed by PIN code wait until every precisely located row is in, so an
  // approximate duplicate can never replace an exact one.
  const corrected: Array<Record<string, unknown>> = [];
  const byPincode: Array<Record<string, unknown>> = [];

  let offset = 0;
  let totalAvailable = Number.POSITIVE_INFINITY;
  let totalRead = 0;
  let totalAccepted = 0;
  let totalApproximate = 0;
  let totalUpserted = 0;
  const statesSeen = new Set<string>();

  const flush = async (): Promise<void> => {
    if (prisma && chunk.length > 0) {
      await flushChunk(prisma, chunk);
      totalUpserted += chunk.length;
    }
    chunk.length = 0;
  };

  const processRecord = async (rec: Record<string, unknown>): Promise<void> => {
    const result = transformRecord(rec, seenKeys, seenSlugs, pincodes);
    if (!result.ok) {
      rejectCounts[result.reason] = (rejectCounts[result.reason] ?? 0) + 1;
      return;
    }
    totalAccepted += 1;
    if (result.row.locationApproximate) totalApproximate += 1;
    statesSeen.add(result.row.state);
    chunk.push(result.row);
    if (chunk.length >= CHUNK_SIZE) await flush();
  };

  try {
    while (offset < totalAvailable && totalRead < maxRecords) {
      const limit = Math.min(PAGE_SIZE, maxRecords - totalRead);
      const url = new URL(`https://api.data.gov.in/resource/${resourceId}`);
      url.searchParams.set("api-key", apiKey);
      url.searchParams.set("format", "json");
      url.searchParams.set("limit", String(limit));
      url.searchParams.set("offset", String(offset));

      const response = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        throw new Error(`OGD_HTTP_${response.status}`);
      }
      const json = (await response.json()) as DataGovHospitalResponse;
      if (typeof json.total === "number") totalAvailable = json.total;
      const records = Array.isArray(json.records) ? json.records : [];
      if (records.length === 0) break;

      for (const rec of records) {
        totalRead += 1;
        const location = resolveLocation(rec, pincodes);
        if (location.ok && location.basis === "corrected") corrected.push(rec);
        else if (location.ok && location.basis === "pincode") byPincode.push(rec);
        else await processRecord(rec);
      }

      offset += records.length;
    }

    for (const rec of corrected) await processRecord(rec);
    for (const rec of byPincode) await processRecord(rec);
    await flush();

    console.info(
      JSON.stringify({
        status: "ok",
        dryRun,
        resourceId,
        totalAvailableInPortal: Number.isFinite(totalAvailable) ? totalAvailable : null,
        totalRead,
        totalAccepted,
        totalApproximate,
        coordsContradictingPincode: corrected.length,
        totalUpserted,
        statesCovered: statesSeen.size,
        rejectCounts,
      }),
    );
  } finally {
    if (prisma) await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  const errName = err instanceof Error ? err.name : "UnknownError";
  console.error(`sync-datagov failed (${errName})`);
  process.exit(1);
});
