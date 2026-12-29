import { Prisma, PrismaClient } from "@prisma/client";
import { getNationalSeedDataset } from "@/server/data/national-seed";

const BATCH_SIZE = 250;

function chunkArray<T>(items: ReadonlyArray<T>, size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required to run seed-dev.");
    process.exit(1);
  }
  if (
    process.env.NODE_ENV === "production" &&
    !process.argv.includes("--confirm-seed")
  ) {
    console.error(
      "Refusing to run seed-dev in NODE_ENV=production without explicit --confirm-seed flag.",
    );
    process.exit(1);
  }

  const dataset = getNationalSeedDataset();
  const prisma = new PrismaClient();

  try {
    // 1. Facilities
    for (const batch of chunkArray(dataset.facilities, BATCH_SIZE)) {
      const values = batch.map(
        (f) => Prisma.sql`(
          ${f.id}, ${f.slug}, ${f.hfrId}, ${f.name}, ${f.nameHi},
          ${f.taglineEn}, ${f.taglineHi}, ${f.facilityType}::"FacilityType",
          ${f.addressEn}, ${f.addressHi}, ${f.city}, ${f.district}, ${f.state},
          ${f.pincode}, ${f.latitude}, ${f.longitude}, ${f.phone},
          ${f.emergencyPhone}, ${f.website}, ${f.isVerified},
          ${f.verifiedAt ? new Date(f.verifiedAt) : null},
          ${f.hasEmergency}, ${f.hasIcu}, ${f.hasBloodBank}, ${f.hasDelivery},
          ${f.hasPediatrics}, ${f.hasDialysis}, ${f.is24x7},
          ${f.ayushmanEmpaneled}, ${f.abdmIntegrated},
          ${f.totalBeds}, ${f.icuBeds}, ${f.ventilators},
          ${f.schemes}::text[], ${f.specialties}::text[], ${f.rating},
          ${f.source}, ${f.sourceDatasetId}, ${f.sourceRecordId}, ${f.license},
          ${new Date(f.ingestedAt)}, NOW()
        )`,
      );

      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO "facilities" (
          "id", "slug", "hfr_id", "name", "name_hi",
          "tagline_en", "tagline_hi", "facility_type",
          "address_en", "address_hi", "city", "district", "state",
          "pincode", "latitude", "longitude", "phone",
          "emergency_phone", "website", "is_verified", "verified_at",
          "has_emergency", "has_icu", "has_blood_bank", "has_delivery",
          "has_pediatrics", "has_dialysis", "is_24x7",
          "ayushman_empaneled", "abdm_integrated",
          "total_beds", "icu_beds", "ventilators",
          "schemes", "specialties", "rating",
          "source", "source_dataset_id", "source_record_id", "license",
          "ingested_at", "updated_at"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("id") DO UPDATE SET
          "slug" = EXCLUDED."slug",
          "hfr_id" = EXCLUDED."hfr_id",
          "name" = EXCLUDED."name",
          "name_hi" = EXCLUDED."name_hi",
          "tagline_en" = EXCLUDED."tagline_en",
          "tagline_hi" = EXCLUDED."tagline_hi",
          "facility_type" = EXCLUDED."facility_type",
          "address_en" = EXCLUDED."address_en",
          "address_hi" = EXCLUDED."address_hi",
          "city" = EXCLUDED."city",
          "district" = EXCLUDED."district",
          "state" = EXCLUDED."state",
          "pincode" = EXCLUDED."pincode",
          "latitude" = EXCLUDED."latitude",
          "longitude" = EXCLUDED."longitude",
          "phone" = EXCLUDED."phone",
          "emergency_phone" = EXCLUDED."emergency_phone",
          "website" = EXCLUDED."website",
          "is_verified" = EXCLUDED."is_verified",
          "verified_at" = EXCLUDED."verified_at",
          "has_emergency" = EXCLUDED."has_emergency",
          "has_icu" = EXCLUDED."has_icu",
          "has_blood_bank" = EXCLUDED."has_blood_bank",
          "has_delivery" = EXCLUDED."has_delivery",
          "has_pediatrics" = EXCLUDED."has_pediatrics",
          "has_dialysis" = EXCLUDED."has_dialysis",
          "is_24x7" = EXCLUDED."is_24x7",
          "ayushman_empaneled" = EXCLUDED."ayushman_empaneled",
          "abdm_integrated" = EXCLUDED."abdm_integrated",
          "total_beds" = EXCLUDED."total_beds",
          "icu_beds" = EXCLUDED."icu_beds",
          "ventilators" = EXCLUDED."ventilators",
          "schemes" = EXCLUDED."schemes",
          "specialties" = EXCLUDED."specialties",
          "rating" = EXCLUDED."rating",
          "updated_at" = NOW()
      `);
    }

    // 2. Blood Centres
    for (const batch of chunkArray(dataset.bloodCentres, BATCH_SIZE)) {
      const values = batch.map(
        (c) => Prisma.sql`(
          ${c.id}, ${c.slug}, ${c.externalCode}, ${c.facilityId},
          ${c.name}, ${c.nameHi}, ${c.category}::"BloodCentreCategory",
          ${c.addressEn}, ${c.addressHi}, ${c.city}, ${c.district}, ${c.state},
          ${c.pincode}, ${c.latitude}, ${c.longitude}, ${c.phone},
          ${c.emergencyPhone}, ${c.licenseNumber}, ${c.is24x7}, ${c.isVerified},
          ${c.source}, ${new Date(c.lastSyncedAt)}, NOW()
        )`,
      );

      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO "blood_centres" (
          "id", "slug", "external_code", "facility_id",
          "name", "name_hi", "category",
          "address_en", "address_hi", "city", "district", "state",
          "pincode", "latitude", "longitude", "phone",
          "emergency_phone", "license_number", "is_24x7", "is_verified",
          "source", "last_synced_at", "updated_at"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("id") DO UPDATE SET
          "slug" = EXCLUDED."slug",
          "external_code" = EXCLUDED."external_code",
          "facility_id" = EXCLUDED."facility_id",
          "name" = EXCLUDED."name",
          "name_hi" = EXCLUDED."name_hi",
          "category" = EXCLUDED."category",
          "city" = EXCLUDED."city",
          "district" = EXCLUDED."district",
          "state" = EXCLUDED."state",
          "pincode" = EXCLUDED."pincode",
          "latitude" = EXCLUDED."latitude",
          "longitude" = EXCLUDED."longitude",
          "phone" = EXCLUDED."phone",
          "emergency_phone" = EXCLUDED."emergency_phone",
          "is_24x7" = EXCLUDED."is_24x7",
          "is_verified" = EXCLUDED."is_verified",
          "last_synced_at" = EXCLUDED."last_synced_at",
          "updated_at" = NOW()
      `);
    }

    // 3. Blood Stock
    for (const batch of chunkArray(dataset.bloodStocks, BATCH_SIZE)) {
      const values = batch.map(
        (s) => Prisma.sql`(
          ${s.id}, ${s.bloodCentreId}, ${s.bloodGroup}::"BloodGroup",
          ${s.component}::"BloodComponent", ${s.componentSubtype},
          ${s.unitsAvailable}, ${s.status}::"StockStatus",
          ${s.source}, ${new Date(s.lastUpdatedAt)}
        )`,
      );

      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO "blood_stock" (
          "id", "blood_centre_id", "blood_group", "component",
          "component_subtype", "units_available", "status",
          "source", "last_updated_at"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("blood_centre_id", "blood_group", "component") DO UPDATE SET
          "component_subtype" = EXCLUDED."component_subtype",
          "units_available" = EXCLUDED."units_available",
          "status" = EXCLUDED."status",
          "source" = EXCLUDED."source",
          "last_updated_at" = EXCLUDED."last_updated_at"
      `);
    }

    // 4. Doctors
    for (const batch of chunkArray(dataset.doctors, BATCH_SIZE)) {
      const values = batch.map(
        (d) => Prisma.sql`(
          ${d.id}, ${d.registrationNumber}, ${d.councilCode},
          ${d.councilNameEn}, ${d.councilNameHi}, ${d.hprIdPublic},
          ${d.fullName}, ${d.fullNameHi}, ${d.specialty}, ${d.specialtyHi},
          ${d.qualifications}::text[], ${d.registrationYear},
          ${d.verificationStatus}::"VerificationStatus",
          ${d.city}, ${d.district}, ${d.state}, ${d.facilityId},
          ${d.roleEn}, ${d.roleHi}, ${d.source},
          ${d.lastVerifiedAt ? new Date(d.lastVerifiedAt) : null}, NOW()
        )`,
      );

      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO "doctors" (
          "id", "registration_number", "council_code",
          "council_name_en", "council_name_hi", "hpr_id_public",
          "full_name", "full_name_hi", "specialty", "specialty_hi",
          "qualifications", "registration_year", "verification_status",
          "city", "district", "state", "facility_id",
          "role_en", "role_hi", "source", "last_verified_at", "updated_at"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("council_code", "registration_number") DO UPDATE SET
          "council_name_en" = EXCLUDED."council_name_en",
          "council_name_hi" = EXCLUDED."council_name_hi",
          "hpr_id_public" = EXCLUDED."hpr_id_public",
          "full_name" = EXCLUDED."full_name",
          "full_name_hi" = EXCLUDED."full_name_hi",
          "specialty" = EXCLUDED."specialty",
          "specialty_hi" = EXCLUDED."specialty_hi",
          "qualifications" = EXCLUDED."qualifications",
          "registration_year" = EXCLUDED."registration_year",
          "verification_status" = EXCLUDED."verification_status",
          "city" = EXCLUDED."city",
          "district" = EXCLUDED."district",
          "state" = EXCLUDED."state",
          "facility_id" = EXCLUDED."facility_id",
          "role_en" = EXCLUDED."role_en",
          "role_hi" = EXCLUDED."role_hi",
          "last_verified_at" = EXCLUDED."last_verified_at",
          "updated_at" = NOW()
      `);
    }

    // 5. Map Grid Cells (~1,800 pre-binned cells)
    for (const batch of chunkArray(dataset.mapGridCells, BATCH_SIZE)) {
      const values = batch.map(
        (cell) => Prisma.sql`(
          ${cell.cellId}, ${cell.latIdx}, ${cell.lngIdx},
          ${cell.centerLat}, ${cell.centerLng},
          ${cell.primaryState}, ${cell.primaryDistrict}, ${cell.primaryDistrictHi},
          ${cell.facilityCount}, ${cell.verifiedCount}, ${cell.emergencyCount},
          ${cell.bloodBankCount}, ${cell.icuCount}, ${cell.deliveryCount},
          ${cell.pediatricsCount}, ${cell.dialysisCount}, ${cell.isIsland}, NOW()
        )`,
      );

      await prisma.$executeRaw(Prisma.sql`
        INSERT INTO "map_grid_cells" (
          "cell_id", "lat_idx", "lng_idx", "center_lat", "center_lng",
          "primary_state", "primary_district", "primary_district_hi",
          "facility_count", "verified_count", "emergency_count", "blood_bank_count",
          "icu_count", "delivery_count", "pediatrics_count", "dialysis_count",
          "is_island", "updated_at"
        )
        VALUES ${Prisma.join(values)}
        ON CONFLICT ("cell_id") DO UPDATE SET
          "primary_state" = EXCLUDED."primary_state",
          "primary_district" = EXCLUDED."primary_district",
          "primary_district_hi" = EXCLUDED."primary_district_hi",
          "facility_count" = EXCLUDED."facility_count",
          "verified_count" = EXCLUDED."verified_count",
          "emergency_count" = EXCLUDED."emergency_count",
          "blood_bank_count" = EXCLUDED."blood_bank_count",
          "icu_count" = EXCLUDED."icu_count",
          "delivery_count" = EXCLUDED."delivery_count",
          "pediatrics_count" = EXCLUDED."pediatrics_count",
          "dialysis_count" = EXCLUDED."dialysis_count",
          "is_island" = EXCLUDED."is_island",
          "updated_at" = NOW()
      `);
    }

    console.info(
      JSON.stringify({
        status: "ok",
        facilities: dataset.facilities.length,
        bloodCentres: dataset.bloodCentres.length,
        bloodStocks: dataset.bloodStocks.length,
        doctors: dataset.doctors.length,
        mapGridCells: dataset.mapGridCells.length,
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : "seed-dev failed";
  console.error(`seed-dev failed: ${message}`);
  process.exit(1);
});
