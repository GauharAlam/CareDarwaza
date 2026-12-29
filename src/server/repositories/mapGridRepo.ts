import { Prisma } from "@prisma/client";
import { CELL_SIZE_KM, isWithinIndiaBounds } from "@/lib/geo/grid";
import {
  mapGridDataSchema,
  type FacilityFilterChip,
  type FallbackReason,
  type MapGridCellDto,
  type MapGridQuery,
} from "@/lib/validators";
import { redisGetJson, redisSetJson } from "@/server/cache/redis";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import {
  CACHE_TTLS,
  DatabaseUnavailableError,
  GRID_D_LAT,
  GRID_KM_PER_DEG_LNG_EQ,
  MAX_GRID_CELLS,
  escapeLikePattern,
  hashCacheKey,
  isDatabaseUnavailableError,
  quantizeBoundsForCache,
  queryDemoMapGrid,
  resolveDistrictHi,
  resolveDistrictMatchTerms,
  resolveStateMatchTerms,
  type MapGridData,
} from "./demoFallback";
import type { RepositoryResult } from "./facilitiesRepo";

interface MapGridCellRow {
  cell_id: string;
  center_lat: number;
  center_lng: number;
  primary_state: string;
  primary_district: string;
  primary_district_hi: string | null;
  facility_count: number;
  verified_count: number;
  emergency_count: number;
  blood_bank_count: number;
  matching_blood_units: number | null;
  is_island: boolean;
}

interface BloodCellAggRow {
  cell_id: string;
  blood_centre_count: number;
  matching_blood_units: number;
}

function facilityChipSql(chip: FacilityFilterChip): Prisma.Sql {
  switch (chip) {
    case "emergency":
      return Prisma.sql`f.has_emergency = true`;
    case "icu":
      return Prisma.sql`f.has_icu = true`;
    case "blood":
      return Prisma.sql`f.has_blood_bank = true`;
    case "delivery":
      return Prisma.sql`f.has_delivery = true`;
    case "sick_child":
      return Prisma.sql`f.has_pediatrics = true`;
    case "dialysis":
      return Prisma.sql`f.has_dialysis = true`;
  }
}

function buildStrictCellDto(
  row: MapGridCellRow,
  overrideBlood?: { bloodBankCount?: number; matchingBloodUnits: number | null },
): MapGridCellDto {
  const district = row.primary_district || "Unknown";
  return {
    cellId: row.cell_id,
    centerLat: Number(row.center_lat),
    centerLng: Number(row.center_lng),
    primaryState: row.primary_state || "India",
    primaryDistrict: district,
    primaryDistrictHi: row.primary_district_hi || resolveDistrictHi(district),
    facilityCount: Math.max(0, Math.trunc(Number(row.facility_count ?? 0))),
    verifiedCount: Math.max(0, Math.trunc(Number(row.verified_count ?? 0))),
    emergencyCount: Math.max(0, Math.trunc(Number(row.emergency_count ?? 0))),
    bloodBankCount: Math.max(
      0,
      Math.trunc(
        overrideBlood?.bloodBankCount !== undefined
          ? overrideBlood.bloodBankCount
          : Number(row.blood_bank_count ?? 0),
      ),
    ),
    matchingBloodUnits:
      overrideBlood !== undefined
        ? overrideBlood.matchingBloodUnits === null
          ? null
          : Math.max(0, Math.trunc(overrideBlood.matchingBloodUnits))
        : row.matching_blood_units === null || row.matching_blood_units === undefined
          ? null
          : Math.max(0, Math.trunc(Number(row.matching_blood_units))),
    isIsland: Boolean(row.is_island),
  };
}

export async function getMapGrid(
  query: MapGridQuery,
): Promise<RepositoryResult<MapGridData>> {
  const hasFilters = query.filters.length > 0;
  const bloodActive =
    query.mode === "blood" ||
    query.group !== undefined ||
    query.component !== undefined;
  const isUnfiltered = !hasFilters && !bloodActive && !query.state && !query.district;
  const ttlSeconds = isUnfiltered
    ? CACHE_TTLS.mapGridUnfiltered
    : CACHE_TTLS.mapGridFiltered;

  const qBounds = quantizeBoundsForCache({
    minLat: query.minLat,
    maxLat: query.maxLat,
    minLng: query.minLng,
    maxLng: query.maxLng,
  });

  const bboxKey = `${qBounds.minLat}_${qBounds.maxLat}_${qBounds.minLng}_${qBounds.maxLng}`;
  const filterHash = hashCacheKey({
    mode: query.mode,
    filters: [...query.filters].sort(),
    group: query.group ?? "",
    component: query.component ?? "",
    inStockOnly: query.inStockOnly,
    state: query.state ?? "",
    district: query.district ?? "",
  });
  const cacheKey = `cd:v1:grid:${bboxKey}:${filterHash}`;

  const cached = await redisGetJson<MapGridData>(cacheKey);
  if (cached.hit && cached.value) {
    const parsed = mapGridDataSchema.strict().safeParse(cached.value);
    if (parsed.success) {
      return {
        data: parsed.data,
        source: "redis",
        degraded: false,
        cacheTtlSeconds: ttlSeconds,
      };
    }
  }
  const redisFallbackReason: FallbackReason | undefined = cached.fallbackReason;

  const prisma = getPrismaClient();
  if (!prisma) {
    if (canUseDemoFallback()) {
      const demo = queryDemoMapGrid(query);
      return {
        data: demo,
        source: "demo",
        degraded: Boolean(redisFallbackReason),
        fallbackReason: redisFallbackReason,
      };
    }
    throw new DatabaseUnavailableError();
  }

  try {
    const gridConditions: Prisma.Sql[] = [
      Prisma.sql`g.center_lat >= ${qBounds.minLat}`,
      Prisma.sql`g.center_lat <= ${qBounds.maxLat}`,
      Prisma.sql`g.center_lng >= ${qBounds.minLng}`,
      Prisma.sql`g.center_lng <= ${qBounds.maxLng}`,
    ];

    if (query.state) {
      const terms = resolveStateMatchTerms(query.state);
      gridConditions.push(
        Prisma.sql`LOWER(g.primary_state) IN (${Prisma.join(terms)})`,
      );
    }
    if (query.district) {
      const terms = resolveDistrictMatchTerms(query.district);
      const parts = terms.map((term) => {
        const pattern = `%${escapeLikePattern(term)}%`;
        return Prisma.sql`LOWER(g.primary_district) LIKE ${pattern} ESCAPE '\\'`;
      });
      gridConditions.push(Prisma.sql`(${Prisma.join(parts, " OR ")})`);
    }

    const baseGridRows = await prisma.$queryRaw<MapGridCellRow[]>(Prisma.sql`
      SELECT
        g.cell_id,
        g.center_lat,
        g.center_lng,
        g.primary_state,
        g.primary_district,
        g.primary_district_hi,
        g.facility_count,
        g.verified_count,
        g.emergency_count,
        g.blood_bank_count,
        NULL::int AS matching_blood_units,
        g.is_island
      FROM map_grid_cells g
      WHERE ${Prisma.join(gridConditions, " AND ")}
      ORDER BY g.facility_count DESC, g.cell_id ASC
      LIMIT ${MAX_GRID_CELLS}
    `);

    const filteredFacMap = new Map<
      string,
      { facilityCount: number; verifiedCount: number; emergencyCount: number; bloodBankCount: number }
    >();

    if (hasFilters) {
      const facConditions: Prisma.Sql[] = [
        Prisma.sql`f.latitude >= ${qBounds.minLat}`,
        Prisma.sql`f.latitude <= ${qBounds.maxLat}`,
        Prisma.sql`f.longitude >= ${qBounds.minLng}`,
        Prisma.sql`f.longitude <= ${qBounds.maxLng}`,
        ...query.filters.map(facilityChipSql),
      ];
      if (query.state) {
        const terms = resolveStateMatchTerms(query.state);
        facConditions.push(Prisma.sql`LOWER(f.state) IN (${Prisma.join(terms)})`);
      }
      if (query.district) {
        const terms = resolveDistrictMatchTerms(query.district);
        const parts = terms.map((term) => {
          const pattern = `%${escapeLikePattern(term)}%`;
          return Prisma.sql`LOWER(f.district) LIKE ${pattern} ESCAPE '\\'`;
        });
        facConditions.push(Prisma.sql`(${Prisma.join(parts, " OR ")})`);
      }

      const aggRows = await prisma.$queryRaw<MapGridCellRow[]>(Prisma.sql`
        WITH binned AS (
          SELECT
            FLOOR(f.latitude / ${GRID_D_LAT})::int AS lat_idx,
            FLOOR(
              f.longitude / (
                ${CELL_SIZE_KM} / GREATEST(
                  ${GRID_KM_PER_DEG_LNG_EQ} * COS(RADIANS((FLOOR(f.latitude / ${GRID_D_LAT}) + 0.5) * ${GRID_D_LAT})),
                  10.0
                )
              )
            )::int AS lng_idx,
            f.state,
            f.district,
            f.is_verified,
            f.has_emergency,
            f.has_blood_bank
          FROM facilities f
          WHERE ${Prisma.join(facConditions, " AND ")}
        )
        SELECT
          ('g25_' || lat_idx || '_' || lng_idx) AS cell_id,
          ROUND((((lat_idx + 0.5) * ${GRID_D_LAT})::numeric), 4)::double precision AS center_lat,
          ROUND((((lng_idx + 0.5) * (${CELL_SIZE_KM} / GREATEST(${GRID_KM_PER_DEG_LNG_EQ} * COS(RADIANS((lat_idx + 0.5) * ${GRID_D_LAT})), 10.0)))::numeric), 4)::double precision AS center_lng,
          MODE() WITHIN GROUP (ORDER BY state) AS primary_state,
          MODE() WITHIN GROUP (ORDER BY district) AS primary_district,
          NULL::text AS primary_district_hi,
          COUNT(*)::int AS facility_count,
          COUNT(*) FILTER (WHERE is_verified)::int AS verified_count,
          COUNT(*) FILTER (WHERE has_emergency)::int AS emergency_count,
          COUNT(*) FILTER (WHERE has_blood_bank)::int AS blood_bank_count,
          NULL::int AS matching_blood_units,
          false AS is_island
        FROM binned
        GROUP BY lat_idx, lng_idx
        ORDER BY facility_count DESC
        LIMIT ${MAX_GRID_CELLS}
      `);

      for (const agg of aggRows) {
        filteredFacMap.set(agg.cell_id, {
          facilityCount: Number(agg.facility_count ?? 0),
          verifiedCount: Number(agg.verified_count ?? 0),
          emergencyCount: Number(agg.emergency_count ?? 0),
          bloodBankCount: Number(agg.blood_bank_count ?? 0),
        });
      }
    }

    const bloodCellMap = new Map<
      string,
      { bloodCentreCount: number; matchingBloodUnits: number }
    >();
    if (bloodActive) {
      const bloodConditions: Prisma.Sql[] = [
        Prisma.sql`bc.latitude >= ${qBounds.minLat}`,
        Prisma.sql`bc.latitude <= ${qBounds.maxLat}`,
        Prisma.sql`bc.longitude >= ${qBounds.minLng}`,
        Prisma.sql`bc.longitude <= ${qBounds.maxLng}`,
      ];
      if (query.group) {
        bloodConditions.push(
          Prisma.sql`bs.blood_group = ${query.group}::"BloodGroup"`,
        );
      }
      if (query.component) {
        bloodConditions.push(
          Prisma.sql`bs.component = ${query.component}::"BloodComponent"`,
        );
      }
      if (query.inStockOnly) {
        bloodConditions.push(Prisma.sql`bs.units_available > 0`);
      }
      if (query.state) {
        const terms = resolveStateMatchTerms(query.state);
        bloodConditions.push(
          Prisma.sql`LOWER(bc.state) IN (${Prisma.join(terms)})`,
        );
      }
      if (query.district) {
        const terms = resolveDistrictMatchTerms(query.district);
        const parts = terms.map((term) => {
          const pattern = `%${escapeLikePattern(term)}%`;
          return Prisma.sql`LOWER(bc.district) LIKE ${pattern} ESCAPE '\\'`;
        });
        bloodConditions.push(Prisma.sql`(${Prisma.join(parts, " OR ")})`);
      }

      const bloodRows = await prisma.$queryRaw<BloodCellAggRow[]>(Prisma.sql`
        WITH binned AS (
          SELECT
            FLOOR(bc.latitude / ${GRID_D_LAT})::int AS lat_idx,
            FLOOR(
              bc.longitude / (
                ${CELL_SIZE_KM} / GREATEST(
                  ${GRID_KM_PER_DEG_LNG_EQ} * COS(RADIANS((FLOOR(bc.latitude / ${GRID_D_LAT}) + 0.5) * ${GRID_D_LAT})),
                  10.0
                )
              )
            )::int AS lng_idx,
            bc.id AS blood_centre_id,
            bs.units_available
          FROM blood_centres bc
          INNER JOIN blood_stock bs ON bs.blood_centre_id = bc.id
          WHERE ${Prisma.join(bloodConditions, " AND ")}
        )
        SELECT
          ('g25_' || lat_idx || '_' || lng_idx) AS cell_id,
          COUNT(DISTINCT blood_centre_id)::int AS blood_centre_count,
          COALESCE(SUM(units_available), 0)::int AS matching_blood_units
        FROM binned
        GROUP BY lat_idx, lng_idx
        LIMIT ${MAX_GRID_CELLS}
      `);

      for (const bRow of bloodRows) {
        bloodCellMap.set(bRow.cell_id, {
          bloodCentreCount: Number(bRow.blood_centre_count ?? 0),
          matchingBloodUnits: Number(bRow.matching_blood_units ?? 0),
        });
      }
    }

    const strictCells: MapGridCellDto[] = [];
    for (const row of baseGridRows) {
      if (!isWithinIndiaBounds(Number(row.center_lat), Number(row.center_lng))) {
        continue;
      }

      const bloodEntry = bloodCellMap.get(row.cell_id);
      if (hasFilters) {
        const facCounts = filteredFacMap.get(row.cell_id);
        strictCells.push(
          buildStrictCellDto(
            {
              ...row,
              facility_count: facCounts?.facilityCount ?? 0,
              verified_count: facCounts?.verifiedCount ?? 0,
              emergency_count: facCounts?.emergencyCount ?? 0,
              blood_bank_count: facCounts?.bloodBankCount ?? 0,
            },
            bloodActive
              ? {
                  bloodBankCount:
                    query.group || query.component
                      ? (bloodEntry?.bloodCentreCount ?? 0)
                      : (facCounts?.bloodBankCount ?? 0),
                  matchingBloodUnits: bloodEntry?.matchingBloodUnits ?? 0,
                }
              : { matchingBloodUnits: null },
          ),
        );
      } else if (bloodActive) {
        strictCells.push(
          buildStrictCellDto(row, {
            bloodBankCount:
              query.group || query.component
                ? (bloodEntry?.bloodCentreCount ?? 0)
                : Number(row.blood_bank_count ?? 0),
            matchingBloodUnits: bloodEntry?.matchingBloodUnits ?? 0,
          }),
        );
      } else {
        strictCells.push(buildStrictCellDto(row));
      }

      if (strictCells.length >= MAX_GRID_CELLS) break;
    }

    const maxFacilityCount = strictCells.reduce(
      (max, c) => (c.facilityCount > max ? c.facilityCount : max),
      0,
    );

    const validated = mapGridDataSchema.strict().parse({
      cellSizeKm: 25 as const,
      bounds: {
        minLat: query.minLat,
        maxLat: query.maxLat,
        minLng: query.minLng,
        maxLng: query.maxLng,
      },
      cells: strictCells,
      maxFacilityCount,
      totalCells: strictCells.length,
    });

    await redisSetJson(cacheKey, validated, ttlSeconds);

    return {
      data: validated,
      source: "postgres",
      degraded: Boolean(redisFallbackReason),
      fallbackReason: redisFallbackReason,
      cacheTtlSeconds: ttlSeconds,
    };
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      if (canUseDemoFallback()) {
        return {
          data: queryDemoMapGrid(query),
          source: "demo",
          degraded: true,
          fallbackReason: redisFallbackReason,
        };
      }
      throw new DatabaseUnavailableError();
    }
    throw error;
  }
}
