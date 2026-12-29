-- CareDarwaza Baseline Migration
-- Enables PostGIS (geospatial indexing/distance) and pg_trgm (fuzzy trigram search)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Enums
CREATE TYPE "FacilityType" AS ENUM (
  'GOVERNMENT',
  'PRIVATE',
  'TRUST',
  'COMMUNITY_HEALTH_CENTER',
  'AIIMS_TERTIARY',
  'BLOOD_BANK_STANDALONE'
);

CREATE TYPE "BloodCentreCategory" AS ENUM (
  'GOVERNMENT',
  'PRIVATE',
  'RED_CROSS',
  'CHARITABLE',
  'HOSPITAL_ATTACHED'
);

CREATE TYPE "BloodGroup" AS ENUM (
  'A_POS',
  'A_NEG',
  'B_POS',
  'B_NEG',
  'AB_POS',
  'AB_NEG',
  'O_POS',
  'O_NEG'
);

CREATE TYPE "BloodComponent" AS ENUM (
  'WHOLE_BLOOD',
  'PRBC',
  'PLATELETS',
  'PLASMA'
);

CREATE TYPE "StockStatus" AS ENUM (
  'AVAILABLE',
  'LOW',
  'CRITICAL',
  'UNAVAILABLE'
);

CREATE TYPE "VerificationStatus" AS ENUM (
  'VERIFIED',
  'PENDING',
  'SUSPENDED',
  'REVOKED',
  'UNVERIFIED'
);

-- Core Facilities Table
CREATE TABLE "facilities" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "hfr_id" TEXT,
  "name" TEXT NOT NULL,
  "name_hi" TEXT NOT NULL,
  "tagline_en" TEXT,
  "tagline_hi" TEXT,
  "facility_type" "FacilityType" NOT NULL,
  "address_en" TEXT NOT NULL,
  "address_hi" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "geom" geography(Point, 4326),
  "phone" TEXT NOT NULL,
  "emergency_phone" TEXT,
  "website" TEXT,
  "is_verified" BOOLEAN NOT NULL DEFAULT false,
  "verified_at" TIMESTAMP(3),
  "has_emergency" BOOLEAN NOT NULL DEFAULT false,
  "has_icu" BOOLEAN NOT NULL DEFAULT false,
  "has_blood_bank" BOOLEAN NOT NULL DEFAULT false,
  "has_delivery" BOOLEAN NOT NULL DEFAULT false,
  "has_pediatrics" BOOLEAN NOT NULL DEFAULT false,
  "has_dialysis" BOOLEAN NOT NULL DEFAULT false,
  "is_24x7" BOOLEAN NOT NULL DEFAULT false,
  "ayushman_empaneled" BOOLEAN NOT NULL DEFAULT false,
  "abdm_integrated" BOOLEAN NOT NULL DEFAULT false,
  "total_beds" INTEGER NOT NULL DEFAULT 0,
  "icu_beds" INTEGER NOT NULL DEFAULT 0,
  "ventilators" INTEGER NOT NULL DEFAULT 0,
  "schemes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "specialties" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rating" DOUBLE PRECISION,
  "source" TEXT NOT NULL DEFAULT 'data.gov.in',
  "source_dataset_id" TEXT,
  "source_record_id" TEXT,
  "license" TEXT NOT NULL DEFAULT 'GODL-India',
  "ingested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "facilities_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "facilities_india_bbox_chk" CHECK (
    "latitude" BETWEEN 6.5 AND 37.5
    AND "longitude" BETWEEN 68.0 AND 97.5
  )
);

-- Blood Centres Table
CREATE TABLE "blood_centres" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "external_code" TEXT,
  "facility_id" TEXT,
  "name" TEXT NOT NULL,
  "name_hi" TEXT NOT NULL,
  "category" "BloodCentreCategory" NOT NULL DEFAULT 'GOVERNMENT',
  "address_en" TEXT NOT NULL,
  "address_hi" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "geom" geography(Point, 4326),
  "phone" TEXT NOT NULL,
  "emergency_phone" TEXT,
  "license_number" TEXT,
  "is_24x7" BOOLEAN NOT NULL DEFAULT false,
  "is_verified" BOOLEAN NOT NULL DEFAULT false,
  "source" TEXT NOT NULL DEFAULT 'ERAKTKOSH_SYNC',
  "last_synced_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "blood_centres_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "blood_centres_india_bbox_chk" CHECK (
    "latitude" BETWEEN 6.5 AND 37.5
    AND "longitude" BETWEEN 68.0 AND 97.5
  ),
  CONSTRAINT "blood_centres_facility_id_fkey"
    FOREIGN KEY ("facility_id") REFERENCES "facilities"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

-- Blood Stock Inventory Table
CREATE TABLE "blood_stock" (
  "id" TEXT NOT NULL,
  "blood_centre_id" TEXT NOT NULL,
  "blood_group" "BloodGroup" NOT NULL,
  "component" "BloodComponent" NOT NULL,
  "component_subtype" TEXT,
  "units_available" INTEGER NOT NULL,
  "status" "StockStatus" NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'ERAKTKOSH_SYNC',
  "last_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "blood_stock_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "blood_stock_units_non_negative_chk" CHECK ("units_available" >= 0),
  CONSTRAINT "blood_stock_blood_centre_id_fkey"
    FOREIGN KEY ("blood_centre_id") REFERENCES "blood_centres"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

-- Doctors Registry Snapshot Table
CREATE TABLE "doctors" (
  "id" TEXT NOT NULL,
  "registration_number" TEXT NOT NULL,
  "council_code" TEXT NOT NULL,
  "council_name_en" TEXT NOT NULL,
  "council_name_hi" TEXT NOT NULL,
  "hpr_id_public" TEXT,
  "full_name" TEXT NOT NULL,
  "full_name_hi" TEXT,
  "specialty" TEXT NOT NULL,
  "specialty_hi" TEXT,
  "qualifications" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "registration_year" INTEGER,
  "verification_status" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "facility_id" TEXT,
  "role_en" TEXT,
  "role_hi" TEXT,
  "source" TEXT NOT NULL DEFAULT 'NMC_IMR_SYNC',
  "last_verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "doctors_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "doctors_facility_id_fkey"
    FOREIGN KEY ("facility_id") REFERENCES "facilities"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

-- Pre-binned ~25 km India Map Grid Cells Table
CREATE TABLE "map_grid_cells" (
  "cell_id" TEXT NOT NULL,
  "lat_idx" INTEGER NOT NULL,
  "lng_idx" INTEGER NOT NULL,
  "center_lat" DOUBLE PRECISION NOT NULL,
  "center_lng" DOUBLE PRECISION NOT NULL,
  "geom" geography(Point, 4326),
  "primary_state" TEXT NOT NULL,
  "primary_district" TEXT NOT NULL,
  "primary_district_hi" TEXT NOT NULL,
  "facility_count" INTEGER NOT NULL DEFAULT 0,
  "verified_count" INTEGER NOT NULL DEFAULT 0,
  "emergency_count" INTEGER NOT NULL DEFAULT 0,
  "blood_bank_count" INTEGER NOT NULL DEFAULT 0,
  "icu_count" INTEGER NOT NULL DEFAULT 0,
  "delivery_count" INTEGER NOT NULL DEFAULT 0,
  "pediatrics_count" INTEGER NOT NULL DEFAULT 0,
  "dialysis_count" INTEGER NOT NULL DEFAULT 0,
  "is_island" BOOLEAN NOT NULL DEFAULT false,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "map_grid_cells_pkey" PRIMARY KEY ("cell_id"),
  CONSTRAINT "map_grid_cells_india_bbox_chk" CHECK (
    "center_lat" BETWEEN 6.5 AND 37.5
    AND "center_lng" BETWEEN 68.0 AND 97.5
  )
);

-- Unique Indexes
CREATE UNIQUE INDEX "facilities_slug_key" ON "facilities"("slug");
CREATE UNIQUE INDEX "facilities_hfr_id_key" ON "facilities"("hfr_id");
CREATE UNIQUE INDEX "blood_centres_slug_key" ON "blood_centres"("slug");
CREATE UNIQUE INDEX "blood_centres_external_code_key" ON "blood_centres"("external_code");
CREATE UNIQUE INDEX "blood_stock_centre_group_component_key"
  ON "blood_stock"("blood_centre_id", "blood_group", "component");
CREATE UNIQUE INDEX "doctors_council_reg_key"
  ON "doctors"("council_code", "registration_number");
CREATE UNIQUE INDEX "map_grid_cells_lat_lng_idx_key"
  ON "map_grid_cells"("lat_idx", "lng_idx");

-- B-Tree Indexes (state, district) & Query Helpers
CREATE INDEX "facilities_state_district_idx" ON "facilities"("state", "district");
CREATE INDEX "facilities_pincode_idx" ON "facilities"("pincode");
CREATE INDEX "facilities_type_idx" ON "facilities"("facility_type");
CREATE INDEX "facilities_flags_idx"
  ON "facilities"("is_verified", "has_emergency", "has_icu", "has_blood_bank");

CREATE INDEX "blood_centres_state_district_idx" ON "blood_centres"("state", "district");
CREATE INDEX "blood_centres_pincode_idx" ON "blood_centres"("pincode");
CREATE INDEX "blood_centres_facility_id_idx" ON "blood_centres"("facility_id");

CREATE INDEX "blood_stock_group_component_units_idx"
  ON "blood_stock"("blood_group", "component", "units_available");
CREATE INDEX "blood_stock_last_updated_idx" ON "blood_stock"("last_updated_at");

CREATE INDEX "doctors_state_district_idx" ON "doctors"("state", "district");
CREATE INDEX "doctors_specialty_idx" ON "doctors"("specialty");
CREATE INDEX "doctors_verification_status_idx" ON "doctors"("verification_status");
CREATE INDEX "doctors_facility_id_idx" ON "doctors"("facility_id");

CREATE INDEX "map_grid_cells_state_district_idx"
  ON "map_grid_cells"("primary_state", "primary_district");
CREATE INDEX "map_grid_cells_coords_idx"
  ON "map_grid_cells"("center_lat", "center_lng");

-- PostGIS GIST Spatial Indexes on geom (geography Point, 4326)
CREATE INDEX "facilities_geom_gist_idx" ON "facilities" USING GIST ("geom");
CREATE INDEX "blood_centres_geom_gist_idx" ON "blood_centres" USING GIST ("geom");
CREATE INDEX "map_grid_cells_geom_gist_idx" ON "map_grid_cells" USING GIST ("geom");

-- pg_trgm GIN Indexes for fast fuzzy/partial text search
CREATE INDEX "facilities_name_trgm_idx" ON "facilities" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "facilities_name_hi_trgm_idx" ON "facilities" USING GIN ("name_hi" gin_trgm_ops);
CREATE INDEX "blood_centres_name_trgm_idx" ON "blood_centres" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "doctors_full_name_trgm_idx" ON "doctors" USING GIN ("full_name" gin_trgm_ops);

-- Trigger functions to keep PostGIS geom synchronized with latitude/longitude
CREATE OR REPLACE FUNCTION sync_point_geom_from_lat_lng()
RETURNS TRIGGER AS $$
BEGIN
  NEW.geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_grid_cell_geom()
RETURNS TRIGGER AS $$
BEGIN
  NEW.geom := ST_SetSRID(ST_MakePoint(NEW.center_lng, NEW.center_lat), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER facilities_sync_geom_trg
BEFORE INSERT OR UPDATE OF latitude, longitude ON "facilities"
FOR EACH ROW EXECUTE FUNCTION sync_point_geom_from_lat_lng();

CREATE TRIGGER blood_centres_sync_geom_trg
BEFORE INSERT OR UPDATE OF latitude, longitude ON "blood_centres"
FOR EACH ROW EXECUTE FUNCTION sync_point_geom_from_lat_lng();

CREATE TRIGGER map_grid_cells_sync_geom_trg
BEFORE INSERT OR UPDATE OF center_lat, center_lng ON "map_grid_cells"
FOR EACH ROW EXECUTE FUNCTION sync_grid_cell_geom();
