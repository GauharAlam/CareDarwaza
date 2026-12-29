-- CareDarwaza Query Performance & Hardening Indexes (New Additive Migration)
-- Never alters existing applied migrations (per .agents/rules/database-geo.md).

-- 1. Functional case-insensitive B-tree indexes matching LOWER()/UPPER() predicates
CREATE INDEX IF NOT EXISTS "facilities_lower_slug_idx"
  ON "facilities" (LOWER("slug"));
CREATE INDEX IF NOT EXISTS "facilities_lower_state_district_idx"
  ON "facilities" (LOWER("state"), LOWER("district"));
CREATE INDEX IF NOT EXISTS "blood_centres_lower_state_district_idx"
  ON "blood_centres" (LOWER("state"), LOWER("district"));
CREATE INDEX IF NOT EXISTS "doctors_lower_state_district_idx"
  ON "doctors" (LOWER("state"), LOWER("district"));
CREATE INDEX IF NOT EXISTS "doctors_upper_council_lower_reg_idx"
  ON "doctors" (UPPER("council_code"), LOWER("registration_number"));
CREATE INDEX IF NOT EXISTS "map_grid_cells_lower_state_district_idx"
  ON "map_grid_cells" (LOWER("primary_state"), LOWER("primary_district"));
CREATE INDEX IF NOT EXISTS "map_grid_cells_fac_count_idx"
  ON "map_grid_cells" ("facility_count" DESC, "cell_id");

-- 2. Composite planar B-tree indexes for exact half-open cellId & bbox filters
CREATE INDEX IF NOT EXISTS "facilities_lat_lng_idx"
  ON "facilities" ("latitude", "longitude");
CREATE INDEX IF NOT EXISTS "blood_centres_lat_lng_idx"
  ON "blood_centres" ("latitude", "longitude");

-- 3. Partial & sort helper indexes
CREATE INDEX IF NOT EXISTS "blood_stock_positive_units_idx"
  ON "blood_stock" ("units_available" DESC)
  WHERE "units_available" > 0;
CREATE INDEX IF NOT EXISTS "facilities_ingested_at_idx"
  ON "facilities" ("ingested_at" DESC);

-- 4. Additional pg_trgm GIN indexes supporting OR-branch fuzzy search columns
CREATE INDEX IF NOT EXISTS "facilities_city_trgm_idx"
  ON "facilities" USING GIN ("city" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "facilities_district_trgm_idx"
  ON "facilities" USING GIN ("district" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "blood_centres_name_hi_trgm_idx"
  ON "blood_centres" USING GIN ("name_hi" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "blood_centres_city_trgm_idx"
  ON "blood_centres" USING GIN ("city" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "blood_centres_district_trgm_idx"
  ON "blood_centres" USING GIN ("district" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "doctors_full_name_hi_trgm_idx"
  ON "doctors" USING GIN ("full_name_hi" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "doctors_specialty_trgm_idx"
  ON "doctors" USING GIN ("specialty" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "doctors_city_trgm_idx"
  ON "doctors" USING GIN ("city" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "doctors_reg_no_trgm_idx"
  ON "doctors" USING GIN ("registration_number" gin_trgm_ops);
