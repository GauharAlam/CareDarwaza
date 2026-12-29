import { Prisma } from "@prisma/client";
import { getServerEnv } from "@/lib/env";
import {
  bloodDataSchema,
  type BloodQuery,
  type BloodStockItem,
  type DataSource,
  type FallbackReason,
  type PaginationMeta,
} from "@/lib/validators";
import { redisGetJson, redisSetJson } from "@/server/cache/redis";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import { getBloodStockProvider } from "@/server/providers/bloodStockProvider";
import {
  BLOOD_STALE_THRESHOLD_MS,
  CACHE_TTLS,
  DatabaseUnavailableError,
  escapeLikePattern,
  getExactCellBounds,
  hashCacheKey,
  isBloodStockStale,
  isDatabaseUnavailableError,
  queryDemoBloodStock,
  resolveDistrictMatchTerms,
  resolveStateMatchTerms,
  toIsoString,
  type BloodData,
} from "./demoFallback";
import type { RepositoryResult } from "./facilitiesRepo";

interface BloodSummaryRow {
  total_rows: number;
  total_centres: number;
  total_units: number;
  newest_update_at: Date | string | null;
  stale_count: number;
}

interface CachedBloodPayload {
  data: BloodData;
  pagination: PaginationMeta;
  lastSyncedAt: string | null;
}

function summarizeFromItems(items: ReadonlyArray<BloodStockItem>) {
  const centreIds = new Set<string>();
  let totalUnits = 0;
  let staleCount = 0;
  let newestMs = -1;
  let newestUpdateAt: string | null = null;

  for (const item of items) {
    centreIds.add(item.bloodCentreId);
    totalUnits += item.unitsAvailable;
    if (item.isStale) staleCount += 1;
    const ms = new Date(item.lastUpdatedAt).getTime();
    if (!Number.isNaN(ms) && ms > newestMs) {
      newestMs = ms;
      newestUpdateAt = item.lastUpdatedAt;
    }
  }

  return {
    totalCentres: centreIds.size,
    totalUnits,
    newestUpdateAt,
    staleCount,
  };
}

async function queryBloodSummaryFromDb(
  query: BloodQuery,
): Promise<{
  totalRows: number;
  totalCentres: number;
  totalUnits: number;
  newestUpdateAt: string | null;
  staleCount: number;
} | null> {
  const prisma = getPrismaClient();
  if (!prisma) return null;

  const conditions: Prisma.Sql[] = [Prisma.sql`1 = 1`];
  if (query.group) {
    conditions.push(Prisma.sql`bs.blood_group = ${query.group}::"BloodGroup"`);
  }
  if (query.component) {
    conditions.push(
      Prisma.sql`bs.component = ${query.component}::"BloodComponent"`,
    );
  }
  if (query.inStockOnly) {
    conditions.push(Prisma.sql`bs.units_available > 0`);
  }
  if (query.state) {
    const terms = resolveStateMatchTerms(query.state);
    conditions.push(Prisma.sql`LOWER(bc.state) IN (${Prisma.join(terms)})`);
  }
  if (query.district) {
    const terms = resolveDistrictMatchTerms(query.district);
    const parts = terms.map((term) => {
      const pattern = `%${escapeLikePattern(term)}%`;
      return Prisma.sql`LOWER(bc.district) LIKE ${pattern} ESCAPE '\\'`;
    });
    conditions.push(Prisma.sql`(${Prisma.join(parts, " OR ")})`);
  }
  if (query.cellId) {
    const bounds = getExactCellBounds(query.cellId);
    if (bounds) {
      conditions.push(
        Prisma.sql`bc.latitude >= ${bounds.minLat} AND bc.latitude < ${bounds.maxLat} AND bc.longitude >= ${bounds.minLng} AND bc.longitude < ${bounds.maxLng}`,
      );
    }
  }
  if (query.lat !== undefined && query.lng !== undefined) {
    conditions.push(
      Prisma.sql`ST_DWithin(bc.geom, ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography, ${query.radiusKm * 1000})`,
    );
  }
  const searchText = query.q?.trim();
  if (searchText) {
    const pattern = `%${escapeLikePattern(searchText)}%`;
    conditions.push(
      Prisma.sql`(
        bc.name ILIKE ${pattern} ESCAPE '\\'
        OR bc.name_hi ILIKE ${pattern} ESCAPE '\\'
        OR bc.city ILIKE ${pattern} ESCAPE '\\'
        OR bc.district ILIKE ${pattern} ESCAPE '\\'
        OR bc.pincode ILIKE ${pattern} ESCAPE '\\'
      )`,
    );
  }

  const staleCutoff = new Date(Date.now() - BLOOD_STALE_THRESHOLD_MS);
  const rows = await prisma.$queryRaw<BloodSummaryRow[]>(Prisma.sql`
    SELECT
      COUNT(*)::int AS total_rows,
      COUNT(DISTINCT bc.id)::int AS total_centres,
      COALESCE(SUM(bs.units_available), 0)::int AS total_units,
      MAX(bs.last_updated_at) AS newest_update_at,
      COUNT(*) FILTER (WHERE bs.last_updated_at < ${staleCutoff})::int AS stale_count
    FROM blood_stock bs
    INNER JOIN blood_centres bc ON bc.id = bs.blood_centre_id
    WHERE ${Prisma.join(conditions, " AND ")}
  `);

  const row = rows[0];
  if (!row) return null;
  return {
    totalRows: Number(row.total_rows ?? 0),
    totalCentres: Number(row.total_centres ?? 0),
    totalUnits: Number(row.total_units ?? 0),
    newestUpdateAt: toIsoString(row.newest_update_at),
    staleCount: Number(row.stale_count ?? 0),
  };
}

export async function searchBloodStock(
  query: BloodQuery,
  requestId: string,
): Promise<RepositoryResult<BloodData>> {
  const hasGps = query.lat !== undefined && query.lng !== undefined;
  const cacheKey = hasGps
    ? null
    : `cd:v1:blood:${hashCacheKey({
        group: query.group ?? "",
        component: query.component ?? "",
        inStockOnly: query.inStockOnly,
        q: query.q ?? "",
        state: query.state ?? "",
        district: query.district ?? "",
        cellId: query.cellId ?? "",
        sort: query.sort ?? "units",
        page: query.page,
        limit: query.limit,
      })}`;

  let redisFallbackReason: FallbackReason | undefined;
  if (cacheKey) {
    const cached = await redisGetJson<CachedBloodPayload>(cacheKey);
    if (cached.hit && cached.value) {
      const parsed = bloodDataSchema.safeParse(cached.value.data);
      if (parsed.success) {
        return {
          data: parsed.data,
          source: "redis",
          degraded: false,
          cacheTtlSeconds: CACHE_TTLS.blood,
          lastSyncedAt: cached.value.lastSyncedAt,
          pagination: cached.value.pagination,
        };
      }
    }
    redisFallbackReason = cached.fallbackReason;
  }

  const provider = getBloodStockProvider();
  const prisma = getPrismaClient();

  if (!prisma && provider.name !== "eraktkosh" && !canUseDemoFallback()) {
    throw new DatabaseUnavailableError();
  }

  const { GOV_API_TIMEOUT_MS } = getServerEnv();
  try {
    const providerResult = await provider.fetchBloodStock(query, {
      signal: AbortSignal.timeout(GOV_API_TIMEOUT_MS),
      requestId,
    });

    const normalizedItems: BloodStockItem[] = providerResult.data.map((item) => ({
      ...item,
      isStale: isBloodStockStale(item.lastUpdatedAt),
    }));

    let summary = summarizeFromItems(normalizedItems);
    let total = providerResult.total ?? normalizedItems.length;

    if (providerResult.source === "postgres" && prisma) {
      try {
        const dbSummary = await queryBloodSummaryFromDb(query);
        if (dbSummary) {
          summary = {
            totalCentres: dbSummary.totalCentres,
            totalUnits: dbSummary.totalUnits,
            newestUpdateAt: dbSummary.newestUpdateAt,
            staleCount: dbSummary.staleCount,
          };
          total = dbSummary.totalRows;
        }
      } catch {
        // Keep item-derived summary if aggregate query fails
      }
    } else if (providerResult.source === "demo") {
      const demo = queryDemoBloodStock(query);
      summary = demo.data.summary;
      total = demo.total;
    }

    const pagination: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    };

    const data = bloodDataSchema.parse({
      items: normalizedItems,
      summary,
    });

    const degraded = providerResult.degraded || Boolean(redisFallbackReason);
    const fallbackReason: FallbackReason | undefined =
      providerResult.fallbackReason ?? redisFallbackReason;
    const source: DataSource = providerResult.source;
    const lastSyncedAt = summary.newestUpdateAt;

    if (cacheKey && source !== "demo") {
      await redisSetJson<CachedBloodPayload>(
        cacheKey,
        { data, pagination, lastSyncedAt },
        CACHE_TTLS.blood,
      );
    }

    return {
      data,
      source,
      degraded,
      fallbackReason,
      cacheTtlSeconds: cacheKey ? CACHE_TTLS.blood : undefined,
      lastSyncedAt,
      pagination,
    };
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      if (canUseDemoFallback()) {
        const demo = queryDemoBloodStock(query);
        return {
          data: bloodDataSchema.parse(demo.data),
          source: "demo",
          degraded: true,
          fallbackReason: redisFallbackReason,
          lastSyncedAt: demo.lastSyncedAt,
          pagination: {
            page: query.page,
            limit: query.limit,
            total: demo.total,
            totalPages: demo.total === 0 ? 0 : Math.ceil(demo.total / query.limit),
          },
        };
      }
      throw new DatabaseUnavailableError();
    }
    throw error;
  }
}
