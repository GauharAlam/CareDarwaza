import { Prisma, type PrismaClient } from "@prisma/client";
import type { NormalizedRow } from "./datagov-transform";

export interface FacilitySource {
  name: string;
  datasetId: string;
  license: string;
}

/** Adds new hospitals and refreshes existing ones, matched by id. */
export async function upsertFacilities(
  prisma: PrismaClient,
  rows: ReadonlyArray<NormalizedRow>,
  source: FacilitySource,
): Promise<void> {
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
      ${source.name}, ${source.datasetId},
      ${r.sourceRecordId}, ${source.license}, NOW(), NOW()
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
