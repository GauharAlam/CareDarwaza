import { getServerEnv } from "@/lib/env";
import {
  doctorsDataSchema,
  type DataSource,
  type DoctorItem,
  type DoctorsQuery,
  type FallbackReason,
  type PaginationMeta,
} from "@/lib/validators";
import { redisGetJson, redisSetJson } from "@/server/cache/redis";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import { getDoctorVerificationProvider } from "@/server/providers/doctorVerificationProvider";
import {
  CACHE_TTLS,
  DatabaseUnavailableError,
  hashCacheKey,
  isDatabaseUnavailableError,
  queryDemoDoctors,
} from "./demoFallback";
import type { RepositoryResult } from "./facilitiesRepo";

interface CachedDoctorsPayload {
  items: DoctorItem[];
  pagination: PaginationMeta;
  lastSyncedAt: string | null;
}

function newestVerificationDate(
  items: ReadonlyArray<DoctorItem>,
): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const item of items) {
    if (!item.lastVerifiedAt) continue;
    const ms = new Date(item.lastVerifiedAt).getTime();
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = item.lastVerifiedAt;
    }
  }
  return latestIso;
}

export async function searchDoctors(
  query: DoctorsQuery,
  requestId: string,
): Promise<RepositoryResult<{ items: DoctorItem[] }>> {
  const cacheKey = `cd:v1:doc:${hashCacheKey({
    q: query.q ?? "",
    regNo: query.regNo ?? "",
    council: query.council ?? "",
    specialty: query.specialty ?? "",
    city: query.city ?? "",
    state: query.state ?? "",
    district: query.district ?? "",
    verifiedOnly: query.verifiedOnly,
    page: query.page,
    limit: query.limit,
  })}`;

  const cached = await redisGetJson<CachedDoctorsPayload>(cacheKey);
  if (cached.hit && cached.value) {
    const parsed = doctorsDataSchema.safeParse({ items: cached.value.items });
    if (parsed.success) {
      return {
        data: parsed.data,
        source: "redis",
        degraded: false,
        cacheTtlSeconds: CACHE_TTLS.doctors,
        lastSyncedAt: cached.value.lastSyncedAt,
        pagination: cached.value.pagination,
      };
    }
  }
  const redisFallbackReason: FallbackReason | undefined = cached.fallbackReason;

  const provider = getDoctorVerificationProvider();
  const prisma = getPrismaClient();

  if (
    !prisma &&
    provider.name !== "nmc" &&
    provider.name !== "abdm_hpr" &&
    !canUseDemoFallback()
  ) {
    throw new DatabaseUnavailableError();
  }

  const { GOV_API_TIMEOUT_MS } = getServerEnv();
  try {
    const providerResult = await provider.searchDoctors(query, {
      signal: AbortSignal.timeout(GOV_API_TIMEOUT_MS),
      requestId,
    });

    const total = providerResult.total ?? providerResult.data.length;
    const pagination: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    };

    const data = doctorsDataSchema.parse({ items: providerResult.data });
    const source: DataSource = providerResult.source;
    const degraded = providerResult.degraded || Boolean(redisFallbackReason);
    const fallbackReason = providerResult.fallbackReason ?? redisFallbackReason;
    const lastSyncedAt = newestVerificationDate(data.items);

    if (source !== "demo") {
      await redisSetJson<CachedDoctorsPayload>(
        cacheKey,
        { items: data.items, pagination, lastSyncedAt },
        CACHE_TTLS.doctors,
      );
    }

    return {
      data,
      source,
      degraded,
      fallbackReason,
      cacheTtlSeconds: CACHE_TTLS.doctors,
      lastSyncedAt,
      pagination,
    };
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      if (canUseDemoFallback()) {
        const demo = queryDemoDoctors(query);
        return {
          data: doctorsDataSchema.parse({ items: demo.items }),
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
