import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Prisma, PrismaClient, type FacilityType } from "@prisma/client";
import { findStateMeta } from "@/data/states-metadata";
import { toSafeHttpUrl } from "@/lib/url-safety";
import {
  isValidIndiaCoords,
  isValidIndianPincode,
  parseNonNegativeInt,
  slugify,
} from "./csv-utils";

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

function cleanGovValue(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).trim();
  if (!str || str === "0" || str.toLowerCase() === "na" || str.toLowerCase() === "n/a" || str === "-") {
    return "";
  }
  return str;
}

function parseCombinedCoords(raw: unknown): { lat: number; lng: number } | null {
  const str = cleanGovValue(raw);
  if (!str) return null;
  const parts = str.split(",").map((p) => Number.parseFloat(p.trim()));
  if (parts.length < 2) return null;
  const lat = parts[0];
  const lng = parts[1];
  if (lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  if (!isValidIndiaCoords(lat, lng)) return null;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

function mapCategory(rawCategory: string, rawCareType: string, name: string): FacilityType {
  const hay = `${rawCategory} ${rawCareType} ${name}`.toUpperCase();
  if (hay.includes("AIIMS") || hay.includes("TERTIARY")) return "AIIMS_TERTIARY";
  if (hay.includes("CHC") || hay.includes("COMMUNITY HEALTH")) return "COMMUNITY_HEALTH_CENTER";
  if (hay.includes("TRUST") || hay.includes("CHARITABLE") || hay.includes("NGO")) return "TRUST";
  if (hay.includes("PRIVATE") || hay.includes("CORPORATE")) return "PRIVATE";
  if (hay.includes("BLOOD BANK")) return "BLOOD_BANK_STANDALONE";
  return "GOVERNMENT";
}

function splitCleanList(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "0")
    .slice(0, 20);
}

interface DataGovHospitalResponse {
  total?: number;
  count?: number;
  records?: Array<Record<string, unknown>>;
}

interface NormalizedRow {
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
  phone: string;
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
  schemes: string[];
  specialties: string[];
  sourceRecordId: string | null;
}

function transformRecord(
  rec: Record<string, unknown>,
  seenKeys: Set<string>,
  seenSlugs: Set<string>,
): { ok: true; row: NormalizedRow } | { ok: false; reason: string } {
  const name = cleanGovValue(rec.hospital_name ?? rec.name);
  if (!name) return { ok: false, reason: "MISSING_NAME" };

  const coords = parseCombinedCoords(rec._location_coordinates ?? rec.location_coordinates);
  if (!coords) return { ok: false, reason: "INVALID_OR_OUT_OF_INDIA_COORDS" };

  const pincode = cleanGovValue(rec._pincode ?? rec.pincode).replace(/\s+/g, "");
  if (!isValidIndianPincode(pincode)) return { ok: false, reason: "INVALID_PINCODE" };

  const rawState = cleanGovValue(rec.state);
  const stateMeta = rawState ? findStateMeta(rawState) : null;
  const state = stateMeta?.nameEn ?? (rawState || "India");
  const district = cleanGovValue(rec.district) || state;
  const city =
    cleanGovValue(rec._town ?? rec.subtown ?? rec._subdistrict) || district;
  const regNo = cleanGovValue(rec.hospital_regis_number);
  const srNo = cleanGovValue(rec._sr_no);
  const hfrId = regNo && regNo.length <= 64 ? `OGD-${regNo}` : null;

  const dedupeKey = hfrId
    ? `hfr:${hfrId.toUpperCase()}`
    : `pin:${pincode}:${slugify(name, 48)}`;
  if (seenKeys.has(dedupeKey)) return { ok: false, reason: "DUPLICATE" };
  seenKeys.add(dedupeKey);

  const hash = createHash("sha256").update(dedupeKey).digest("hex");
  let slug = slugify(`${name}-${pincode}`, 70);
  if (seenSlugs.has(slug)) {
    slug = `${slugify(name, 62)}-${hash.slice(0, 6)}`;
  }
  seenSlugs.add(slug);

  const addressRaw =
    cleanGovValue(rec._address_original_first_line ?? rec._location) ||
    `${city}, ${district}, ${state}`;
  const phone =
    cleanGovValue(rec.telephone) ||
    cleanGovValue(rec.mobile_number) ||
    cleanGovValue(rec.helpline) ||
    cleanGovValue(rec._tollfree) ||
    "108";
  const emergencyPhone =
    cleanGovValue(rec.emergency_num) ||
    cleanGovValue(rec._ambulance_phone_no) ||
    null;

  const facilitiesText = `${cleanGovValue(rec.facilities)} ${cleanGovValue(rec.miscellaneous_facilities)}`.toLowerCase();
  const specialtiesRaw = cleanGovValue(rec.specialties);
  const specialtiesText = specialtiesRaw.toLowerCase();
  const empanelmentRaw = cleanGovValue(rec.empanelment_or_collaboration_with);
  const empanelmentLower = empanelmentRaw.toLowerCase();
  const emergencyServiceVal = cleanGovValue(rec._emergency_services).toLowerCase();

  const hasEmergency =
    Boolean(emergencyPhone) ||
    emergencyServiceVal === "yes" ||
    emergencyServiceVal.includes("24") ||
    facilitiesText.includes("emergency") ||
    facilitiesText.includes("casualty");
  const hasBloodBank =
    Boolean(cleanGovValue(rec._bloodbank_phone_no)) ||
    facilitiesText.includes("blood");
  const hasIcu = facilitiesText.includes("icu") || facilitiesText.includes("intensive care");
  const hasDelivery =
    facilitiesText.includes("delivery") ||
    facilitiesText.includes("maternity") ||
    specialtiesText.includes("obstetric") ||
    specialtiesText.includes("gynaec");
  const hasPediatrics =
    specialtiesText.includes("pediatr") ||
    specialtiesText.includes("paediatr") ||
    facilitiesText.includes("nicu") ||
    facilitiesText.includes("picu");
  const hasDialysis =
    facilitiesText.includes("dialysis") || specialtiesText.includes("nephro");
  const is24x7 = emergencyServiceVal.includes("24") || hasEmergency;
  const ayushmanEmpaneled =
    empanelmentLower.includes("pmjay") ||
    empanelmentLower.includes("ayushman") ||
    empanelmentLower.includes("rsby");

  return {
    ok: true,
    row: {
      id: `fac_ogd_${hash.slice(0, 20)}`,
      slug,
      hfrId,
      name,
      nameHi: name,
      facilityType: mapCategory(
        cleanGovValue(rec.hospital_category),
        cleanGovValue(rec._hospital_care_type),
        name,
      ),
      addressEn: addressRaw,
      addressHi: addressRaw,
      city,
      district,
      state,
      pincode,
      latitude: coords.lat,
      longitude: coords.lng,
      phone,
      emergencyPhone,
      website: toSafeHttpUrl(cleanGovValue(rec.website)),
      hasEmergency,
      hasIcu,
      hasBloodBank,
      hasDelivery,
      hasPediatrics,
      hasDialysis,
      is24x7,
      ayushmanEmpaneled,
      totalBeds: parseNonNegativeInt(cleanGovValue(rec._total_num_beds)),
      schemes: splitCleanList(empanelmentRaw),
      specialties: splitCleanList(specialtiesRaw),
      sourceRecordId: srNo || null,
    },
  };
}

async function flushChunk(prisma: PrismaClient, rows: NormalizedRow[]): Promise<void> {
  if (rows.length === 0) return;

  const values = rows.map(
    (r) => Prisma.sql`(
      ${r.id}, ${r.slug}, ${r.hfrId}, ${r.name}, ${r.nameHi},
      ${r.facilityType}::"FacilityType", ${r.addressEn}, ${r.addressHi},
      ${r.city}, ${r.district}, ${r.state}, ${r.pincode},
      ${r.latitude}, ${r.longitude}, ${r.phone}, ${r.emergencyPhone}, ${r.website},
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
      "latitude", "longitude", "phone", "emergency_phone", "website",
      "has_emergency", "has_icu", "has_blood_bank", "has_delivery",
      "has_pediatrics", "has_dialysis", "is_24x7", "ayushman_empaneled",
      "total_beds", "schemes", "specialties",
      "source", "source_dataset_id", "source_record_id", "license",
      "ingested_at", "updated_at"
    )
    VALUES ${Prisma.join(values)}
    ON CONFLICT ("id") DO UPDATE SET
      "name" = EXCLUDED."name",
      "facility_type" = EXCLUDED."facility_type",
      "address_en" = EXCLUDED."address_en",
      "city" = EXCLUDED."city",
      "district" = EXCLUDED."district",
      "state" = EXCLUDED."state",
      "pincode" = EXCLUDED."pincode",
      "latitude" = EXCLUDED."latitude",
      "longitude" = EXCLUDED."longitude",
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

  const prisma = dryRun ? null : new PrismaClient();
  const seenKeys = new Set<string>();
  const seenSlugs = new Set<string>();
  const rejectCounts: Record<string, number> = {};
  const chunk: NormalizedRow[] = [];

  let offset = 0;
  let totalAvailable = Number.POSITIVE_INFINITY;
  let totalRead = 0;
  let totalAccepted = 0;
  let totalUpserted = 0;
  const statesSeen = new Set<string>();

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
        const result = transformRecord(rec, seenKeys, seenSlugs);
        if (result.ok) {
          totalAccepted += 1;
          statesSeen.add(result.row.state);
          if (prisma) {
            chunk.push(result.row);
            if (chunk.length >= CHUNK_SIZE) {
              await flushChunk(prisma, chunk);
              totalUpserted += chunk.length;
              chunk.length = 0;
            }
          }
        } else {
          rejectCounts[result.reason] = (rejectCounts[result.reason] ?? 0) + 1;
        }
      }

      offset += records.length;
    }

    if (prisma && chunk.length > 0) {
      await flushChunk(prisma, chunk);
      totalUpserted += chunk.length;
    }

    console.info(
      JSON.stringify({
        status: "ok",
        dryRun,
        resourceId,
        totalAvailableInPortal: Number.isFinite(totalAvailable) ? totalAvailable : null,
        totalRead,
        totalAccepted,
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
