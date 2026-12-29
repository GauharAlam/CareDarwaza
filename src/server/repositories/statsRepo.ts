import { Prisma } from "@prisma/client";
import { findStateMeta } from "@/data/states-metadata";
import { getServerEnv } from "@/lib/env";
import {
  locationsDataSchema,
  statsSummaryDataSchema,
  type FallbackReason,
  type LocationsQuery,
  type StatsSummaryData,
} from "@/lib/validators";
import { redisGetJson, redisSetJson } from "@/server/cache/redis";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import {
  CACHE_TTLS,
  DatabaseUnavailableError,
  buildLocationsResponse,
  hashCacheKey,
  isDatabaseUnavailableError,
  queryDemoLocations,
  queryDemoStatsSummary,
  toIsoString,
  type LocationsData,
} from "./demoFallback";
import type { RepositoryResult } from "./facilitiesRepo";

interface StatsSummaryRow {
  total_facilities: number;
  verified_facilities: number;
  emergency_24x7_count: number;
  blood_centre_count: number;
  active_blood_units: number;
  ayushman_empaneled_count: number;
  verified_doctors_count: number;
  states_and_uts_covered: number;
  districts_covered: number;
  grid_cells_count: number;
  has_blood_stock: boolean;
  has_doctors: boolean;
  last_synced_at: Date | string | null;
}

interface StateCountRow {
  state: string;
  facility_count: number;
  blood_bank_count: number;
}

interface DistrictCountRow {
  state: string;
  district: string;
  facility_count: number;
  blood_bank_count: number;
}

export async function getStatsSummary(): Promise<
  RepositoryResult<StatsSummaryData>
> {
  const cacheKey = "cd:v1:stats:summary";
  const cached = await redisGetJson<StatsSummaryData>(cacheKey);
  if (cached.hit && cached.value) {
    const parsed = statsSummaryDataSchema.safeParse(cached.value);
    if (parsed.success) {
      return {
        data: parsed.data,
        source: "redis",
        degraded: false,
        cacheTtlSeconds: CACHE_TTLS.statsSummary,
        lastSyncedAt: parsed.data.lastSyncedAt,
      };
    }
  }
  const redisFallbackReason: FallbackReason | undefined = cached.fallbackReason;

  const prisma = getPrismaClient();
  if (!prisma) {
    if (canUseDemoFallback()) {
      const demo = statsSummaryDataSchema.parse(queryDemoStatsSummary());
      return {
        data: demo,
        source: "demo",
        degraded: Boolean(redisFallbackReason),
        fallbackReason: redisFallbackReason,
        lastSyncedAt: demo.lastSyncedAt,
      };
    }
    throw new DatabaseUnavailableError();
  }

  try {
    const rows = await prisma.$queryRaw<StatsSummaryRow[]>(Prisma.sql`
      SELECT
        (SELECT COUNT(*)::int FROM facilities) AS total_facilities,
        (SELECT COUNT(*)::int FROM facilities WHERE is_verified = true) AS verified_facilities,
        (SELECT COUNT(*)::int FROM facilities WHERE has_emergency = true AND is_24x7 = true) AS emergency_24x7_count,
        (SELECT COUNT(*)::int FROM blood_centres) AS blood_centre_count,
        (SELECT COALESCE(SUM(units_available), 0)::int FROM blood_stock WHERE units_available > 0) AS active_blood_units,
        (SELECT COUNT(*)::int FROM facilities WHERE ayushman_empaneled = true) AS ayushman_empaneled_count,
        (SELECT COUNT(*)::int FROM doctors WHERE verification_status = 'VERIFIED') AS verified_doctors_count,
        (SELECT COUNT(DISTINCT LOWER(state))::int FROM facilities) AS states_and_uts_covered,
        (SELECT COUNT(DISTINCT (LOWER(state) || '|' || LOWER(district)))::int FROM facilities) AS districts_covered,
        (SELECT COUNT(*)::int FROM map_grid_cells) AS grid_cells_count,
        EXISTS (SELECT 1 FROM blood_stock) AS has_blood_stock,
        EXISTS (SELECT 1 FROM doctors) AS has_doctors,
        GREATEST(
          (SELECT MAX(ingested_at) FROM facilities),
          (SELECT MAX(last_updated_at) FROM blood_stock),
          (SELECT MAX(last_verified_at) FROM doctors)
        ) AS last_synced_at
    `);

    const row = rows[0];
    const env = getServerEnv();
    const data = statsSummaryDataSchema.parse({
      totalFacilities: Math.max(0, Number(row?.total_facilities ?? 0)),
      verifiedFacilities: Math.max(0, Number(row?.verified_facilities ?? 0)),
      emergency24x7Count: Math.max(0, Number(row?.emergency_24x7_count ?? 0)),
      bloodCentreCount: Math.max(0, Number(row?.blood_centre_count ?? 0)),
      activeBloodUnits: Math.max(0, Number(row?.active_blood_units ?? 0)),
      ayushmanEmpaneledCount: Math.max(
        0,
        Number(row?.ayushman_empaneled_count ?? 0),
      ),
      verifiedDoctorsCount: Math.max(0, Number(row?.verified_doctors_count ?? 0)),
      statesAndUtsCovered: Math.max(0, Number(row?.states_and_uts_covered ?? 0)),
      districtsCovered: Math.max(0, Number(row?.districts_covered ?? 0)),
      gridCellsCount: Math.max(0, Number(row?.grid_cells_count ?? 0)),
      bloodSearchAvailable:
        Boolean(env.GOV_BLOOD_API_URL) || Boolean(row?.has_blood_stock),
      doctorSearchAvailable:
        Boolean(env.NMC_API_URL) || Boolean(row?.has_doctors),
      lastSyncedAt: toIsoString(row?.last_synced_at ?? null),
    });

    await redisSetJson(cacheKey, data, CACHE_TTLS.statsSummary);

    return {
      data,
      source: "postgres",
      degraded: Boolean(redisFallbackReason),
      fallbackReason: redisFallbackReason,
      cacheTtlSeconds: CACHE_TTLS.statsSummary,
      lastSyncedAt: data.lastSyncedAt,
    };
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      if (canUseDemoFallback()) {
        const demo = statsSummaryDataSchema.parse(queryDemoStatsSummary());
        return {
          data: demo,
          source: "demo",
          degraded: true,
          fallbackReason: redisFallbackReason,
          lastSyncedAt: demo.lastSyncedAt,
        };
      }
      throw new DatabaseUnavailableError();
    }
    throw error;
  }
}

export async function getLocations(
  query: LocationsQuery,
): Promise<RepositoryResult<LocationsData>> {
  const stateKey = query.state
    ? hashCacheKey({ state: query.state.trim().toLowerCase() })
    : "all";
  const qPart = query.q
    ? `:${hashCacheKey({ q: query.q.trim().toLowerCase() })}`
    : "";
  const cacheKey = `cd:v1:loc:${stateKey}:${query.includeCounts}${qPart}`;

  const cached = await redisGetJson<LocationsData>(cacheKey);
  if (cached.hit && cached.value) {
    const parsed = locationsDataSchema.safeParse(cached.value);
    if (parsed.success) {
      return {
        data: parsed.data,
        source: "redis",
        degraded: false,
        cacheTtlSeconds: CACHE_TTLS.locations,
      };
    }
  }
  const redisFallbackReason: FallbackReason | undefined = cached.fallbackReason;

  if (!query.includeCounts) {
    const data = locationsDataSchema.parse(buildLocationsResponse(query));
    await redisSetJson(cacheKey, data, CACHE_TTLS.locations);
    return {
      data,
      source: "postgres",
      degraded: Boolean(redisFallbackReason),
      fallbackReason: redisFallbackReason,
      cacheTtlSeconds: CACHE_TTLS.locations,
    };
  }

  const prisma = getPrismaClient();
  if (!prisma) {
    if (canUseDemoFallback()) {
      return {
        data: locationsDataSchema.parse(queryDemoLocations(query)),
        source: "demo",
        degraded: Boolean(redisFallbackReason),
        fallbackReason: redisFallbackReason,
      };
    }
    throw new DatabaseUnavailableError();
  }

  try {
    const [stateRows, districtRows] = await Promise.all([
      prisma.$queryRaw<StateCountRow[]>(Prisma.sql`
        SELECT
          f.state,
          COUNT(*)::int AS facility_count,
          COUNT(*) FILTER (WHERE f.has_blood_bank = true)::int AS blood_bank_count
        FROM facilities f
        GROUP BY f.state
      `),
      prisma.$queryRaw<DistrictCountRow[]>(Prisma.sql`
        SELECT
          f.state,
          f.district,
          COUNT(*)::int AS facility_count,
          COUNT(*) FILTER (WHERE f.has_blood_bank = true)::int AS blood_bank_count
        FROM facilities f
        GROUP BY f.state, f.district
      `),
    ]);

    const stateCounts = new Map<
      string,
      { facilityCount: number; bloodBankCount: number }
    >();
    for (const row of stateRows) {
      const meta = findStateMeta(row.state);
      const countObj = {
        facilityCount: Math.max(0, Number(row.facility_count ?? 0)),
        bloodBankCount: Math.max(0, Number(row.blood_bank_count ?? 0)),
      };
      if (meta) {
        stateCounts.set(meta.code.toLowerCase(), countObj);
        stateCounts.set(meta.nameEn.toLowerCase(), countObj);
      }
      stateCounts.set(row.state.trim().toLowerCase(), countObj);
    }

    const districtCounts = new Map<
      string,
      { facilityCount: number; bloodBankCount: number }
    >();
    for (const row of districtRows) {
      const meta = findStateMeta(row.state);
      const countObj = {
        facilityCount: Math.max(0, Number(row.facility_count ?? 0)),
        bloodBankCount: Math.max(0, Number(row.blood_bank_count ?? 0)),
      };
      const districtLower = row.district.trim().toLowerCase();
      districtCounts.set(
        `${(meta?.nameEn ?? row.state).toLowerCase()}|${districtLower}`,
        countObj,
      );
      if (meta) {
        districtCounts.set(
          `${meta.code.toLowerCase()}|${districtLower}`,
          countObj,
        );
      }
    }

    const data = locationsDataSchema.parse(
      buildLocationsResponse(query, stateCounts, districtCounts),
    );
    await redisSetJson(cacheKey, data, CACHE_TTLS.locations);

    return {
      data,
      source: "postgres",
      degraded: Boolean(redisFallbackReason),
      fallbackReason: redisFallbackReason,
      cacheTtlSeconds: CACHE_TTLS.locations,
    };
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      if (canUseDemoFallback()) {
        return {
          data: locationsDataSchema.parse(queryDemoLocations(query)),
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
