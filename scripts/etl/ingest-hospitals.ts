import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { Prisma, PrismaClient, type FacilityType } from "@prisma/client";
import { findStateMeta } from "@/data/states-metadata";
import { toSafeHttpUrl } from "@/lib/url-safety";
import {
  escapeCsvField,
  isValidIndiaCoords,
  isValidIndianPincode,
  parseBooleanFlag,
  parseNonNegativeInt,
  slugify,
  streamCsvRecords,
} from "./csv-utils";

const CHUNK_SIZE = 1000;

interface NormalizedFacilityRow {
  id: string;
  slug: string;
  hfrId: string | null;
  name: string;
  nameHi: string;
  facilityType: FacilityType;
  addressEn: string;
  addressHi: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string | null;
  emergencyPhone: string | null;
  website: string | null;
  hasEmergency: boolean;
  hasIcu: boolean;
  hasBloodBank: boolean;
  hasDelivery: boolean;
  hasPediatrics: boolean;
  hasDialysis: boolean;
  is24x7: boolean;
  ayushmanEmpaneled: boolean;
  totalBeds: number;
  icuBeds: number;
  ventilators: number;
  schemes: string[];
  specialties: string[];
  source: string;
  sourceDatasetId: string;
  sourceRecordId: string | null;
}

function mapFacilityType(raw: string | undefined): FacilityType {
  const norm = (raw ?? "").trim().toUpperCase();
  if (norm.includes("AIIMS") || norm.includes("TERTIARY")) return "AIIMS_TERTIARY";
  if (norm.includes("BLOOD")) return "BLOOD_BANK_STANDALONE";
  if (norm.includes("CHC") || norm.includes("COMMUNITY")) return "COMMUNITY_HEALTH_CENTER";
  if (norm.includes("TRUST") || norm.includes("CHARITABLE") || norm.includes("NGO")) return "TRUST";
  if (norm.includes("PRIVATE") || norm.includes("CORPORATE")) return "PRIVATE";
  return "GOVERNMENT";
}

function splitList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[;|]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 20);
}

function stableId(seed: string): string {
  const hash = createHash("sha256").update(seed).digest("hex").slice(0, 20);
  return `fac_etl_${hash}`;
}

async function flushChunk(
  prisma: PrismaClient,
  rows: NormalizedFacilityRow[],
): Promise<void> {
  if (rows.length === 0) return;

  const withHfr = rows.filter((r) => r.hfrId !== null);
  const withoutHfr = rows.filter((r) => r.hfrId === null);

  const buildValues = (batch: NormalizedFacilityRow[]) =>
    batch.map(
      (r) => Prisma.sql`(
        ${r.id},
        ${r.slug},
        ${r.hfrId},
        ${r.name},
        ${r.nameHi},
        ${r.facilityType}::"FacilityType",
        ${r.addressEn},
        ${r.addressHi},
        ${r.city},
        ${r.district},
        ${r.state},
        ${r.pincode},
        ${r.latitude},
        ${r.longitude},
        ${r.phone},
        ${r.emergencyPhone},
        ${r.website},
        ${r.hasEmergency},
        ${r.hasIcu},
        ${r.hasBloodBank},
        ${r.hasDelivery},
        ${r.hasPediatrics},
        ${r.hasDialysis},
        ${r.is24x7},
        ${r.ayushmanEmpaneled},
        ${r.totalBeds},
        ${r.icuBeds},
        ${r.ventilators},
        ${r.schemes}::text[],
        ${r.specialties}::text[],
        ${r.source},
        ${r.sourceDatasetId},
        ${r.sourceRecordId},
        'GODL-India',
        NOW(),
        NOW()
      )`,
    );

  if (withHfr.length > 0) {
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "facilities" (
        "id", "slug", "hfr_id", "name", "name_hi", "facility_type",
        "address_en", "address_hi", "city", "district", "state", "pincode",
        "latitude", "longitude", "phone", "emergency_phone", "website",
        "has_emergency", "has_icu", "has_blood_bank", "has_delivery",
        "has_pediatrics", "has_dialysis", "is_24x7", "ayushman_empaneled",
        "total_beds", "icu_beds", "ventilators", "schemes", "specialties",
        "source", "source_dataset_id", "source_record_id", "license",
        "ingested_at", "updated_at"
      )
      VALUES ${Prisma.join(buildValues(withHfr))}
      ON CONFLICT ("hfr_id") DO UPDATE SET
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
        "location_approximate" = false,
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
        "icu_beds" = EXCLUDED."icu_beds",
        "ventilators" = EXCLUDED."ventilators",
        "schemes" = EXCLUDED."schemes",
        "specialties" = EXCLUDED."specialties",
        "source" = EXCLUDED."source",
        "source_dataset_id" = EXCLUDED."source_dataset_id",
        "source_record_id" = EXCLUDED."source_record_id",
        "updated_at" = NOW()
    `);
  }

  if (withoutHfr.length > 0) {
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "facilities" (
        "id", "slug", "hfr_id", "name", "name_hi", "facility_type",
        "address_en", "address_hi", "city", "district", "state", "pincode",
        "latitude", "longitude", "phone", "emergency_phone", "website",
        "has_emergency", "has_icu", "has_blood_bank", "has_delivery",
        "has_pediatrics", "has_dialysis", "is_24x7", "ayushman_empaneled",
        "total_beds", "icu_beds", "ventilators", "schemes", "specialties",
        "source", "source_dataset_id", "source_record_id", "license",
        "ingested_at", "updated_at"
      )
      VALUES ${Prisma.join(buildValues(withoutHfr))}
      ON CONFLICT ("slug") DO UPDATE SET
        "name" = EXCLUDED."name",
        "address_en" = EXCLUDED."address_en",
        "city" = EXCLUDED."city",
        "district" = EXCLUDED."district",
        "state" = EXCLUDED."state",
        "pincode" = EXCLUDED."pincode",
        "latitude" = EXCLUDED."latitude",
        "longitude" = EXCLUDED."longitude",
        "location_approximate" = false,
        "phone" = EXCLUDED."phone",
        "has_emergency" = EXCLUDED."has_emergency",
        "has_icu" = EXCLUDED."has_icu",
        "has_blood_bank" = EXCLUDED."has_blood_bank",
        "has_delivery" = EXCLUDED."has_delivery",
        "has_pediatrics" = EXCLUDED."has_pediatrics",
        "has_dialysis" = EXCLUDED."has_dialysis",
        "is_24x7" = EXCLUDED."is_24x7",
        "ayushman_empaneled" = EXCLUDED."ayushman_empaneled",
        "total_beds" = EXCLUDED."total_beds",
        "icu_beds" = EXCLUDED."icu_beds",
        "ventilators" = EXCLUDED."ventilators",
        "updated_at" = NOW()
    `);
  }
}

async function main(): Promise<void> {
  const csvPath = process.argv[2];
  if (!csvPath) {
    console.error("Usage: tsx scripts/etl/ingest-hospitals.ts <path-to-csv>");
    process.exit(1);
  }
  const resolvedCsvPath = path.resolve(process.cwd(), csvPath);
  if (!existsSync(resolvedCsvPath)) {
    console.error(`CSV file not found: ${resolvedCsvPath}`);
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required to run ingest-hospitals.");
    process.exit(1);
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rejectsDir = path.resolve(process.cwd(), "data/etl-rejects");
  mkdirSync(rejectsDir, { recursive: true });
  const rejectsPath = path.join(rejectsDir, `${timestamp}.csv`);
  const rejectStream = createWriteStream(rejectsPath, { encoding: "utf8" });
  rejectStream.write("row_number,reason_code,hfr_id,name,state,pincode,raw_json\n");

  const writeReject = (
    rowNumber: number,
    reasonCode: string,
    record: Record<string, string>,
  ) => {
    const fields = [
      rowNumber,
      reasonCode,
      record.hfr_id ?? "",
      record.name ?? "",
      record.state ?? "",
      record.pincode ?? "",
      JSON.stringify(record),
    ];
    rejectStream.write(`${fields.map(escapeCsvField).join(",")}\n`);
  };

  const datasetId = path.basename(resolvedCsvPath);
  const prisma = new PrismaClient();
  const seenKeys = new Set<string>();
  const seenSlugs = new Set<string>();
  const chunk: NormalizedFacilityRow[] = [];

  let totalRead = 0;
  let totalAccepted = 0;
  let totalRejected = 0;
  let totalUpserted = 0;

  try {
    for await (const { rowNumber, record } of streamCsvRecords(resolvedCsvPath)) {
      totalRead += 1;

      const name = (record.name ?? "").trim();
      if (!name) {
        totalRejected += 1;
        writeReject(rowNumber, "MISSING_NAME", record);
        continue;
      }

      const lat = Number.parseFloat(record.latitude ?? "");
      const lng = Number.parseFloat(record.longitude ?? "");
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        totalRejected += 1;
        writeReject(rowNumber, "INVALID_COORDS", record);
        continue;
      }
      if (!isValidIndiaCoords(lat, lng)) {
        totalRejected += 1;
        writeReject(rowNumber, "OUT_OF_INDIA_BOUNDS", record);
        continue;
      }

      const pincode = (record.pincode ?? "").replace(/\s+/g, "");
      if (!isValidIndianPincode(pincode)) {
        totalRejected += 1;
        writeReject(rowNumber, "INVALID_PINCODE", record);
        continue;
      }

      const rawState = (record.state ?? "").trim();
      const stateMeta = rawState ? findStateMeta(rawState) : null;
      const state = stateMeta?.nameEn ?? (rawState || "Unknown");
      const district = (record.district ?? "").trim() || state;
      const city = (record.city ?? "").trim() || district;
      const hfrId = (record.hfr_id ?? "").trim() || null;

      const dedupeKey = hfrId
        ? `hfr:${hfrId.toUpperCase()}`
        : `pin:${pincode}:${slugify(name, 48)}`;
      if (seenKeys.has(dedupeKey)) {
        totalRejected += 1;
        writeReject(rowNumber, "DUPLICATE_IN_FILE", record);
        continue;
      }
      seenKeys.add(dedupeKey);

      const baseSlug = slugify(
        hfrId ? `${name}-${hfrId.slice(-6)}` : `${name}-${pincode}`,
        76,
      );
      let slug = baseSlug;
      if (seenSlugs.has(slug)) {
        const suffix = createHash("sha1").update(dedupeKey).digest("hex").slice(0, 6);
        slug = `${slugify(baseSlug, 69)}-${suffix}`;
      }
      seenSlugs.add(slug);

      chunk.push({
        id: stableId(dedupeKey),
        slug,
        hfrId,
        name,
        nameHi: (record.name_hi ?? "").trim() || name,
        facilityType: mapFacilityType(record.facility_type),
        addressEn: (record.address_en ?? "").trim() || `${city}, ${district}, ${state}`,
        addressHi: (record.address_hi ?? "").trim() || (record.address_en ?? "").trim() || `${city}, ${district}, ${state}`,
        city,
        district,
        state,
        pincode,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        phone: (record.phone ?? "").trim() || null,
        emergencyPhone: (record.emergency_phone ?? "").trim() || null,
        website: toSafeHttpUrl(record.website),
        hasEmergency: parseBooleanFlag(record.has_emergency),
        hasIcu: parseBooleanFlag(record.has_icu),
        hasBloodBank: parseBooleanFlag(record.has_blood_bank),
        hasDelivery: parseBooleanFlag(record.has_delivery),
        hasPediatrics: parseBooleanFlag(record.has_pediatrics),
        hasDialysis: parseBooleanFlag(record.has_dialysis),
        is24x7: parseBooleanFlag(record.is_24x7),
        ayushmanEmpaneled: parseBooleanFlag(record.ayushman_empaneled),
        totalBeds: parseNonNegativeInt(record.total_beds),
        icuBeds: parseNonNegativeInt(record.icu_beds),
        ventilators: parseNonNegativeInt(record.ventilators),
        schemes: splitList(record.schemes),
        specialties: splitList(record.specialties),
        source: "data.gov.in",
        sourceDatasetId: datasetId,
        sourceRecordId: (record.source_record_id ?? "").trim() || null,
      });
      totalAccepted += 1;

      if (chunk.length >= CHUNK_SIZE) {
        await flushChunk(prisma, chunk);
        totalUpserted += chunk.length;
        chunk.length = 0;
      }
    }

    if (chunk.length > 0) {
      await flushChunk(prisma, chunk);
      totalUpserted += chunk.length;
      chunk.length = 0;
    }

    console.info(
      JSON.stringify({
        status: "ok",
        csvPath: resolvedCsvPath,
        totalRead,
        totalAccepted,
        totalUpserted,
        totalRejected,
        rejectsFile: rejectsPath,
      }),
    );
  } finally {
    await new Promise<void>((resolve) => {
      rejectStream.end(() => resolve());
    });
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  const errName = err instanceof Error ? err.name : "UnknownError";
  console.error(`ingest-hospitals failed (${errName})`);
  process.exit(1);
});
