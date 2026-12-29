import { Prisma, PrismaClient } from "@prisma/client";
import { CELL_SIZE_KM, INDIA_BOUNDS } from "@/lib/geo/grid";
import { loadEnvLocalIfMissing } from "../load-env";

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG_EQ = 111.32;
const D_LAT = CELL_SIZE_KM / KM_PER_DEG_LAT;

interface CountResult {
  count: bigint;
}

/**
 * Rebuilds `map_grid_cells` atomically in PostgreSQL using PostGIS
 * `ST_SnapToGrid` to aggregate both `facilities` and standalone `blood_centres`
 * into deterministic ~25 km cells (`g25_<latIdx>_<lngIdx>`).
 */
async function main(): Promise<void> {
  loadEnvLocalIfMissing();
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required to run build-map-grid.");
    process.exit(1);
  }

  const prisma = new PrismaClient({
    datasourceUrl: process.env.DIRECT_URL || process.env.DATABASE_URL,
  });
  const halfLat = D_LAT / 2;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`DELETE FROM "map_grid_cells"`);

      await tx.$executeRaw(Prisma.sql`
        WITH combined_points AS (
          SELECT
            f."state" AS state,
            f."district" AS district,
            f."geom" AS geom,
            1 AS fac_inc,
            CASE WHEN f."is_verified" THEN 1 ELSE 0 END AS ver_inc,
            CASE WHEN f."has_emergency" THEN 1 ELSE 0 END AS emg_inc,
            CASE WHEN f."has_blood_bank" THEN 1 ELSE 0 END AS bb_inc,
            CASE WHEN f."has_icu" THEN 1 ELSE 0 END AS icu_inc,
            CASE WHEN f."has_delivery" THEN 1 ELSE 0 END AS del_inc,
            CASE WHEN f."has_pediatrics" THEN 1 ELSE 0 END AS ped_inc,
            CASE WHEN f."has_dialysis" THEN 1 ELSE 0 END AS dia_inc
          FROM "facilities" f
          WHERE f."geom" IS NOT NULL

          UNION ALL

          SELECT
            bc."state" AS state,
            bc."district" AS district,
            bc."geom" AS geom,
            0 AS fac_inc,
            0 AS ver_inc,
            0 AS emg_inc,
            1 AS bb_inc,
            0 AS icu_inc,
            0 AS del_inc,
            0 AS ped_inc,
            0 AS dia_inc
          FROM "blood_centres" bc
          WHERE bc."facility_id" IS NULL
            AND bc."geom" IS NOT NULL
        ),
        lat_binned AS (
          SELECT
            cp.*,
            FLOOR(
              ST_Y(ST_SnapToGrid(cp.geom::geometry, 0.0, ${halfLat}, 0.0001, ${D_LAT}))
              / ${D_LAT}
            )::int AS lat_idx
          FROM combined_points cp
        ),
        cells_indexed AS (
          SELECT
            lb.*,
            (lb.lat_idx + 0.5) * ${D_LAT} AS raw_center_lat,
            ${CELL_SIZE_KM} / GREATEST(
              ${KM_PER_DEG_LNG_EQ} * COS(RADIANS((lb.lat_idx + 0.5) * ${D_LAT})),
              10.0
            ) AS d_lng
          FROM lat_binned lb
        ),
        snapped AS (
          SELECT
            ci.lat_idx,
            FLOOR(
              ST_X(ST_SnapToGrid(ci.geom::geometry, ci.d_lng / 2.0, 0.0, ci.d_lng, 0.0001))
              / ci.d_lng
            )::int AS lng_idx,
            ROUND(ci.raw_center_lat::numeric, 4)::double precision AS center_lat,
            ROUND(((FLOOR(
              ST_X(ST_SnapToGrid(ci.geom::geometry, ci.d_lng / 2.0, 0.0, ci.d_lng, 0.0001))
              / ci.d_lng
            )::int + 0.5) * ci.d_lng)::numeric, 4)::double precision AS center_lng,
            ci.state,
            ci.district,
            ci.fac_inc,
            ci.ver_inc,
            ci.emg_inc,
            ci.bb_inc,
            ci.icu_inc,
            ci.del_inc,
            ci.ped_inc,
            ci.dia_inc
          FROM cells_indexed ci
        ),
        aggregated AS (
          SELECT
            'g25_' || lat_idx::text || '_' || lng_idx::text AS cell_id,
            lat_idx,
            lng_idx,
            center_lat,
            center_lng,
            MODE() WITHIN GROUP (ORDER BY state) AS primary_state,
            MODE() WITHIN GROUP (ORDER BY district) AS primary_district,
            SUM(fac_inc)::int AS facility_count,
            SUM(ver_inc)::int AS verified_count,
            SUM(emg_inc)::int AS emergency_count,
            SUM(bb_inc)::int AS blood_bank_count,
            SUM(icu_inc)::int AS icu_count,
            SUM(del_inc)::int AS delivery_count,
            SUM(ped_inc)::int AS pediatrics_count,
            SUM(dia_inc)::int AS dialysis_count
          FROM snapped
          WHERE center_lat BETWEEN ${INDIA_BOUNDS.minLat} AND ${INDIA_BOUNDS.maxLat}
            AND center_lng BETWEEN ${INDIA_BOUNDS.minLng} AND ${INDIA_BOUNDS.maxLng}
          GROUP BY lat_idx, lng_idx, center_lat, center_lng
        )
        INSERT INTO "map_grid_cells" (
          "cell_id", "lat_idx", "lng_idx", "center_lat", "center_lng",
          "primary_state", "primary_district", "primary_district_hi",
          "facility_count", "verified_count", "emergency_count", "blood_bank_count",
          "icu_count", "delivery_count", "pediatrics_count", "dialysis_count",
          "is_island", "updated_at"
        )
        SELECT
          cell_id,
          lat_idx,
          lng_idx,
          center_lat,
          center_lng,
          primary_state,
          primary_district,
          primary_district,
          facility_count,
          verified_count,
          emergency_count,
          blood_bank_count,
          icu_count,
          delivery_count,
          pediatrics_count,
          dialysis_count,
          (
            UPPER(primary_state) LIKE '%LAKSHADWEEP%'
            OR UPPER(primary_state) LIKE '%ANDAMAN%'
          ) AS is_island,
          NOW()
        FROM aggregated
        ON CONFLICT ("cell_id") DO UPDATE SET
          "primary_state" = EXCLUDED."primary_state",
          "primary_district" = EXCLUDED."primary_district",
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
    }, { timeout: 60_000 });

    const rows = await prisma.$queryRaw<CountResult[]>(
      Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "map_grid_cells"`,
    );
    console.info(
      JSON.stringify({
        status: "ok",
        gridCellsBuilt: Number(rows[0]?.count ?? 0n),
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : "build-map-grid failed";
  console.error(`build-map-grid failed: ${message}`);
  process.exit(1);
});
