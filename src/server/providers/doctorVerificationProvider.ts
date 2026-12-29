import { Prisma } from "@prisma/client";
import { z } from "zod";
import { findStateMeta } from "@/data/states-metadata";
import { getServerEnv } from "@/lib/env";
import { escapeLikePattern } from "@/lib/sql-utils";
import {
  verificationStatusSchema,
  type DoctorItem,
  type DoctorsQuery,
  type FallbackReason,
  type VerificationStatusValue,
} from "@/lib/validators";
import { getNationalSeedDataset } from "@/server/data/national-seed";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import type {
  DoctorVerificationProvider,
  ProviderContext,
  ProviderResult,
} from "./types";

const CIRCUIT_WINDOW_MS = 60_000;
const CIRCUIT_OPEN_MS = 60_000;
const CIRCUIT_FAILURE_THRESHOLD = 3;

interface CircuitBreakerState {
  failures: number[];
  openUntilMs: number;
}

const nmcCircuit: CircuitBreakerState = {
  failures: [],
  openUntilMs: 0,
};

function isCircuitOpen(nowMs: number): boolean {
  return nmcCircuit.openUntilMs > nowMs;
}

function recordCircuitFailure(nowMs: number): void {
  nmcCircuit.failures = nmcCircuit.failures.filter(
    (ts) => nowMs - ts <= CIRCUIT_WINDOW_MS,
  );
  nmcCircuit.failures.push(nowMs);
  if (nmcCircuit.failures.length >= CIRCUIT_FAILURE_THRESHOLD) {
    nmcCircuit.openUntilMs = nowMs + CIRCUIT_OPEN_MS;
    nmcCircuit.failures = [];
  }
}

function resetCircuit(): void {
  nmcCircuit.failures = [];
  nmcCircuit.openUntilMs = 0;
}

function combineAbortSignals(
  parent: AbortSignal,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void; timedOut: () => boolean } {
  const controller = new AbortController();
  let didTimeout = false;

  const onParentAbort = () => {
    controller.abort(parent.reason);
  };

  if (parent.aborted) {
    controller.abort(parent.reason);
  } else {
    parent.addEventListener("abort", onParentAbort, { once: true });
  }

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort(new Error("PROVIDER_TIMEOUT"));
  }, timeoutMs);

  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      clearTimeout(timer);
      parent.removeEventListener("abort", onParentAbort);
    },
  };
}

function resolveStateFilterName(rawState: string | undefined): string | null {
  if (!rawState) return null;
  const meta = findStateMeta(rawState);
  return meta ? meta.nameEn : rawState.trim();
}

function mapDemoDoctors(): DoctorItem[] {
  const seed = getNationalSeedDataset();
  const facById = new Map(seed.facilities.map((f) => [f.id, f]));

  return seed.doctors.map((doc) => {
    const fac = doc.facilityId ? (facById.get(doc.facilityId) ?? null) : null;
    return {
      id: doc.id,
      fullName: doc.fullName,
      fullNameHi: doc.fullNameHi,
      registrationNumber: doc.registrationNumber,
      councilCode: doc.councilCode,
      councilNameEn: doc.councilNameEn,
      councilNameHi: doc.councilNameHi,
      registrationYear: doc.registrationYear,
      qualifications: doc.qualifications,
      specialty: doc.specialty,
      specialtyHi: doc.specialtyHi,
      verificationStatus: doc.verificationStatus,
      hprLinked: Boolean(doc.hprIdPublic),
      city: doc.city,
      district: doc.district,
      state: doc.state,
      affiliation: fac
        ? {
            facilityId: fac.id,
            facilitySlug: fac.slug,
            facilityName: fac.name,
            facilityNameHi: fac.nameHi,
            roleEn: doc.roleEn,
            roleHi: doc.roleHi,
          }
        : null,
      source: "demo",
      lastVerifiedAt: doc.lastVerifiedAt,
    };
  });
}

function filterAndPaginateDemoDoctors(query: DoctorsQuery): {
  items: DoctorItem[];
  total: number;
} {
  const all = mapDemoDoctors();
  const qLower = query.q?.trim().toLowerCase() ?? null;
  const regLower = query.regNo?.trim().toLowerCase() ?? null;
  const councilLower = query.council?.trim().toLowerCase() ?? null;
  const specialtyLower = query.specialty?.trim().toLowerCase() ?? null;
  const cityLower = query.city?.trim().toLowerCase() ?? null;
  const districtLower = query.district?.trim().toLowerCase() ?? null;
  const stateFilter = resolveStateFilterName(query.state)?.toLowerCase() ?? null;

  const filtered = all.filter((doc) => {
    if (query.verifiedOnly && doc.verificationStatus !== "VERIFIED") return false;
    if (regLower && !doc.registrationNumber.toLowerCase().includes(regLower)) {
      return false;
    }
    if (councilLower && doc.councilCode.toLowerCase() !== councilLower) {
      return false;
    }
    if (specialtyLower) {
      const hay = `${doc.specialty} ${doc.specialtyHi ?? ""}`.toLowerCase();
      if (!hay.includes(specialtyLower)) return false;
    }
    if (cityLower && !doc.city.toLowerCase().includes(cityLower)) return false;
    if (districtLower && !doc.district.toLowerCase().includes(districtLower)) {
      return false;
    }
    if (stateFilter && doc.state.toLowerCase() !== stateFilter) return false;
    if (qLower) {
      const hay = `${doc.fullName} ${doc.fullNameHi ?? ""} ${doc.registrationNumber} ${doc.specialty} ${doc.specialtyHi ?? ""} ${doc.city} ${doc.councilCode} ${doc.affiliation?.facilityName ?? ""}`.toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    const aVer = a.verificationStatus === "VERIFIED" ? 0 : 1;
    const bVer = b.verificationStatus === "VERIFIED" ? 0 : 1;
    return aVer - bVer || a.fullName.localeCompare(b.fullName);
  });

  const total = filtered.length;
  const offset = (query.page - 1) * query.limit;
  return {
    items: filtered.slice(offset, offset + query.limit),
    total,
  };
}

interface DoctorRow {
  id: string;
  registration_number: string;
  council_code: string;
  council_name_en: string;
  council_name_hi: string;
  hpr_linked: boolean;
  full_name: string;
  full_name_hi: string | null;
  specialty: string;
  specialty_hi: string | null;
  qualifications: string[];
  registration_year: number | null;
  verification_status: VerificationStatusValue;
  city: string;
  district: string;
  state: string;
  facility_id: string | null;
  facility_slug: string | null;
  facility_name: string | null;
  facility_name_hi: string | null;
  role_en: string | null;
  role_hi: string | null;
  source: string;
  last_verified_at: Date | null;
}

interface CountRow {
  total: bigint;
}

function rowToDoctorItem(row: DoctorRow): DoctorItem {
  return {
    id: row.id,
    fullName: row.full_name,
    fullNameHi: row.full_name_hi,
    registrationNumber: row.registration_number,
    councilCode: row.council_code,
    councilNameEn: row.council_name_en,
    councilNameHi: row.council_name_hi,
    registrationYear: row.registration_year,
    qualifications: row.qualifications ?? [],
    specialty: row.specialty,
    specialtyHi: row.specialty_hi,
    verificationStatus: row.verification_status,
    hprLinked: row.hpr_linked,
    city: row.city,
    district: row.district,
    state: row.state,
    affiliation:
      row.facility_id && row.facility_slug && row.facility_name
        ? {
            facilityId: row.facility_id,
            facilitySlug: row.facility_slug,
            facilityName: row.facility_name,
            facilityNameHi: row.facility_name_hi ?? row.facility_name,
            roleEn: row.role_en,
            roleHi: row.role_hi,
          }
        : null,
    source: row.source,
    lastVerifiedAt: row.last_verified_at
      ? row.last_verified_at.toISOString()
      : null,
  };
}

export class PostgresDoctorAdapter implements DoctorVerificationProvider {
  public readonly name = "postgres" as const;

  async searchDoctors(
    query: DoctorsQuery,
    _ctx: ProviderContext,
  ): Promise<ProviderResult<DoctorItem[]>> {
    const prisma = getPrismaClient();
    if (!prisma) {
      if (canUseDemoFallback()) {
        const demo = filterAndPaginateDemoDoctors(query);
        return {
          data: demo.items,
          source: "demo",
          degraded: true,
          total: demo.total,
        };
      }
      throw new Error("DATABASE_UNAVAILABLE");
    }

    try {
      const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];

      if (query.verifiedOnly) {
        conditions.push(
          Prisma.sql`d."verification_status" = 'VERIFIED'::"VerificationStatus"`,
        );
      }
      if (query.regNo) {
        const regPattern = `${escapeLikePattern(query.regNo.trim())}%`;
        conditions.push(
          Prisma.sql`d."registration_number" ILIKE ${regPattern} ESCAPE '\\'`,
        );
      }
      if (query.council) {
        conditions.push(
          Prisma.sql`UPPER(d."council_code") = UPPER(${query.council.trim()})`,
        );
      }
      if (query.specialty) {
        const pattern = `%${escapeLikePattern(query.specialty.trim())}%`;
        conditions.push(
          Prisma.sql`(d."specialty" ILIKE ${pattern} ESCAPE '\\' OR d."specialty_hi" ILIKE ${pattern} ESCAPE '\\')`,
        );
      }
      if (query.city) {
        const pattern = `%${escapeLikePattern(query.city.trim())}%`;
        conditions.push(Prisma.sql`d."city" ILIKE ${pattern} ESCAPE '\\'`);
      }
      if (query.district) {
        const pattern = `%${escapeLikePattern(query.district.trim())}%`;
        conditions.push(Prisma.sql`d."district" ILIKE ${pattern} ESCAPE '\\'`);
      }
      const resolvedState = resolveStateFilterName(query.state);
      if (resolvedState) {
        conditions.push(
          Prisma.sql`LOWER(d."state") = LOWER(${resolvedState})`,
        );
      }

      let orderSql = Prisma.sql`
        CASE WHEN d."verification_status" = 'VERIFIED'::"VerificationStatus" THEN 0 ELSE 1 END ASC,
        d."full_name" ASC
      `;

      if (query.q) {
        const term = query.q.trim();
        const pattern = `%${escapeLikePattern(term)}%`;
        conditions.push(
          Prisma.sql`(
            d."full_name" ILIKE ${pattern} ESCAPE '\\'
            OR d."full_name_hi" ILIKE ${pattern} ESCAPE '\\'
            OR d."registration_number" ILIKE ${pattern} ESCAPE '\\'
            OR d."specialty" ILIKE ${pattern} ESCAPE '\\'
            OR d."city" ILIKE ${pattern} ESCAPE '\\'
            OR d."full_name" % ${term}
          )`,
        );
        orderSql = Prisma.sql`
          similarity(d."full_name", ${term}) DESC,
          CASE WHEN d."verification_status" = 'VERIFIED'::"VerificationStatus" THEN 0 ELSE 1 END ASC,
          d."full_name" ASC
        `;
      }

      const whereSql = Prisma.join(conditions, " AND ");
      const offset = (query.page - 1) * query.limit;

      const [rows, countRows] = await Promise.all([
        prisma.$queryRaw<DoctorRow[]>(Prisma.sql`
          SELECT
            d."id",
            d."registration_number",
            d."council_code",
            d."council_name_en",
            d."council_name_hi",
            (d."hpr_id_public" IS NOT NULL) AS hpr_linked,
            d."full_name",
            d."full_name_hi",
            d."specialty",
            d."specialty_hi",
            d."qualifications",
            d."registration_year",
            d."verification_status",
            d."city",
            d."district",
            d."state",
            d."facility_id",
            f."slug" AS facility_slug,
            f."name" AS facility_name,
            f."name_hi" AS facility_name_hi,
            d."role_en",
            d."role_hi",
            d."source",
            d."last_verified_at"
          FROM "doctors" d
          LEFT JOIN "facilities" f ON f."id" = d."facility_id"
          WHERE ${whereSql}
          ORDER BY ${orderSql}
          LIMIT ${query.limit} OFFSET ${offset}
        `),
        prisma.$queryRaw<CountRow[]>(Prisma.sql`
          SELECT COUNT(*)::bigint AS total
          FROM "doctors" d
          WHERE ${whereSql}
        `),
      ]);

      return {
        data: rows.map(rowToDoctorItem),
        source: "postgres",
        degraded: false,
        total: Number(countRows[0]?.total ?? 0n),
      };
    } catch {
      if (canUseDemoFallback()) {
        const demo = filterAndPaginateDemoDoctors(query);
        return {
          data: demo.items,
          source: "demo",
          degraded: true,
          total: demo.total,
        };
      }
      throw new Error("DATABASE_UNAVAILABLE");
    }
  }

  async verifyRegistration(
    regNo: string,
    council: string | undefined,
    _ctx: ProviderContext,
  ): Promise<ProviderResult<DoctorItem | null>> {
    const prisma = getPrismaClient();
    if (!prisma) {
      if (canUseDemoFallback()) {
        const regLower = regNo.trim().toLowerCase();
        const councilLower = council?.trim().toLowerCase();
        const match =
          mapDemoDoctors().find(
            (d) =>
              d.registrationNumber.toLowerCase() === regLower &&
              (!councilLower || d.councilCode.toLowerCase() === councilLower),
          ) ?? null;
        return {
          data: match,
          source: "demo",
          degraded: true,
        };
      }
      throw new Error("DATABASE_UNAVAILABLE");
    }

    try {
      const conditions: Prisma.Sql[] = [
        Prisma.sql`LOWER(d."registration_number") = LOWER(${regNo.trim()})`,
      ];
      if (council?.trim()) {
        conditions.push(
          Prisma.sql`UPPER(d."council_code") = UPPER(${council.trim()})`,
        );
      }
      const whereSql = Prisma.join(conditions, " AND ");

      const rows = await prisma.$queryRaw<DoctorRow[]>(Prisma.sql`
        SELECT
          d."id",
          d."registration_number",
          d."council_code",
          d."council_name_en",
          d."council_name_hi",
          (d."hpr_id_public" IS NOT NULL) AS hpr_linked,
          d."full_name",
          d."full_name_hi",
          d."specialty",
          d."specialty_hi",
          d."qualifications",
          d."registration_year",
          d."verification_status",
          d."city",
          d."district",
          d."state",
          d."facility_id",
          f."slug" AS facility_slug,
          f."name" AS facility_name,
          f."name_hi" AS facility_name_hi,
          d."role_en",
          d."role_hi",
          d."source",
          d."last_verified_at"
        FROM "doctors" d
        LEFT JOIN "facilities" f ON f."id" = d."facility_id"
        WHERE ${whereSql}
        LIMIT 1
      `);

      return {
        data: rows[0] ? rowToDoctorItem(rows[0]) : null,
        source: "postgres",
        degraded: false,
      };
    } catch {
      if (canUseDemoFallback()) {
        const regLower = regNo.trim().toLowerCase();
        const councilLower = council?.trim().toLowerCase();
        const match =
          mapDemoDoctors().find(
            (d) =>
              d.registrationNumber.toLowerCase() === regLower &&
              (!councilLower || d.councilCode.toLowerCase() === councilLower),
          ) ?? null;
        return {
          data: match,
          source: "demo",
          degraded: true,
        };
      }
      throw new Error("DATABASE_UNAVAILABLE");
    }
  }
}

const nmcDoctorSchema = z.object({
  id: z.string().min(1).optional(),
  registrationNumber: z.string().min(1),
  councilCode: z.string().min(1),
  councilNameEn: z.string().min(1).optional(),
  councilNameHi: z.string().min(1).optional(),
  fullName: z.string().min(1),
  fullNameHi: z.string().nullable().optional(),
  specialty: z.string().min(1),
  specialtyHi: z.string().nullable().optional(),
  qualifications: z.array(z.string()).default([]),
  registrationYear: z.coerce.number().int().min(1940).max(2100).nullable().optional(),
  verificationStatus: verificationStatusSchema.default("UNVERIFIED"),
  hprLinked: z.boolean().optional(),
  city: z.string().min(1).default("Unknown"),
  district: z.string().min(1).default("Unknown"),
  state: z.string().min(1).default("India"),
  lastVerifiedAt: z.string().datetime().nullable().optional(),
});

const nmcEnvelopeSchema = z.union([
  z.array(nmcDoctorSchema),
  z.object({ items: z.array(nmcDoctorSchema) }),
  z.object({ records: z.array(nmcDoctorSchema) }),
  z.object({ data: z.array(nmcDoctorSchema) }),
]);

function extractNmcRecords(
  parsed: z.infer<typeof nmcEnvelopeSchema>,
): Array<z.infer<typeof nmcDoctorSchema>> {
  if (Array.isArray(parsed)) return parsed;
  if ("items" in parsed) return parsed.items;
  if ("records" in parsed) return parsed.records;
  return parsed.data;
}

function toPublicDoctorItem(rec: z.infer<typeof nmcDoctorSchema>): DoctorItem {
  return {
    id: rec.id ?? `nmc_${rec.councilCode}_${rec.registrationNumber}`,
    fullName: rec.fullName,
    fullNameHi: rec.fullNameHi ?? null,
    registrationNumber: rec.registrationNumber,
    councilCode: rec.councilCode,
    councilNameEn: rec.councilNameEn ?? rec.councilCode,
    councilNameHi: rec.councilNameHi ?? rec.councilNameEn ?? rec.councilCode,
    registrationYear: rec.registrationYear ?? null,
    qualifications: rec.qualifications,
    specialty: rec.specialty,
    specialtyHi: rec.specialtyHi ?? null,
    verificationStatus: rec.verificationStatus,
    hprLinked: rec.hprLinked ?? false,
    city: rec.city,
    district: rec.district,
    state: rec.state,
    affiliation: null,
    source: "nmc",
    lastVerifiedAt: rec.lastVerifiedAt ?? null,
  };
}

export class NmcApiAdapter implements DoctorVerificationProvider {
  public readonly name = "nmc" as const;
  private readonly fallback: PostgresDoctorAdapter;

  constructor(fallback = new PostgresDoctorAdapter()) {
    this.fallback = fallback;
  }

  private async fallbackSearch(
    query: DoctorsQuery,
    ctx: ProviderContext,
    reason: FallbackReason,
  ): Promise<ProviderResult<DoctorItem[]>> {
    const res = await this.fallback.searchDoctors(query, ctx);
    return {
      ...res,
      degraded: true,
      fallbackReason: reason,
    };
  }

  private async fallbackVerify(
    regNo: string,
    council: string | undefined,
    ctx: ProviderContext,
    reason: FallbackReason,
  ): Promise<ProviderResult<DoctorItem | null>> {
    const res = await this.fallback.verifyRegistration(regNo, council, ctx);
    return {
      ...res,
      degraded: true,
      fallbackReason: reason,
    };
  }

  async searchDoctors(
    query: DoctorsQuery,
    ctx: ProviderContext,
  ): Promise<ProviderResult<DoctorItem[]>> {
    const env = getServerEnv();
    if (!env.NMC_API_URL) {
      return this.fallbackSearch(query, ctx, "PROVIDER_UNCONFIGURED");
    }

    if (isCircuitOpen(Date.now())) {
      return this.fallbackSearch(query, ctx, "PROVIDER_CIRCUIT_OPEN");
    }

    const url = new URL(env.NMC_API_URL);
    if (query.q) url.searchParams.set("q", query.q);
    if (query.regNo) url.searchParams.set("regNo", query.regNo);
    if (query.council) url.searchParams.set("council", query.council);
    if (query.specialty) url.searchParams.set("specialty", query.specialty);
    if (query.state) url.searchParams.set("state", query.state);
    if (query.district) url.searchParams.set("district", query.district);
    if (query.city) url.searchParams.set("city", query.city);
    url.searchParams.set("verifiedOnly", String(query.verifiedOnly));
    url.searchParams.set("page", String(query.page));
    url.searchParams.set("limit", String(query.limit));

    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Request-Id": ctx.requestId,
    };
    if (env.NMC_API_KEY) {
      headers["x-api-key"] = env.NMC_API_KEY;
    }

    const combined = combineAbortSignals(ctx.signal, env.GOV_API_TIMEOUT_MS);
    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers,
        signal: combined.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        recordCircuitFailure(Date.now());
        return this.fallbackSearch(query, ctx, "PROVIDER_ERROR");
      }

      const rawJson: unknown = await response.json();
      const parsed = nmcEnvelopeSchema.safeParse(rawJson);
      if (!parsed.success) {
        recordCircuitFailure(Date.now());
        return this.fallbackSearch(query, ctx, "PROVIDER_ERROR");
      }

      resetCircuit();
      const items = extractNmcRecords(parsed.data).map(toPublicDoctorItem);
      return {
        data: items.slice(0, query.limit),
        source: "nmc",
        degraded: false,
        total: items.length,
      };
    } catch {
      recordCircuitFailure(Date.now());
      const reason: FallbackReason = combined.timedOut()
        ? "PROVIDER_TIMEOUT"
        : "PROVIDER_ERROR";
      return this.fallbackSearch(query, ctx, reason);
    } finally {
      combined.cleanup();
    }
  }

  async verifyRegistration(
    regNo: string,
    council: string | undefined,
    ctx: ProviderContext,
  ): Promise<ProviderResult<DoctorItem | null>> {
    const env = getServerEnv();
    if (!env.NMC_API_URL) {
      return this.fallbackVerify(regNo, council, ctx, "PROVIDER_UNCONFIGURED");
    }

    if (isCircuitOpen(Date.now())) {
      return this.fallbackVerify(regNo, council, ctx, "PROVIDER_CIRCUIT_OPEN");
    }

    const url = new URL(env.NMC_API_URL);
    url.searchParams.set("regNo", regNo.trim());
    if (council?.trim()) {
      url.searchParams.set("council", council.trim());
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Request-Id": ctx.requestId,
    };
    if (env.NMC_API_KEY) {
      headers["x-api-key"] = env.NMC_API_KEY;
    }

    const combined = combineAbortSignals(ctx.signal, env.GOV_API_TIMEOUT_MS);
    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers,
        signal: combined.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        recordCircuitFailure(Date.now());
        return this.fallbackVerify(regNo, council, ctx, "PROVIDER_ERROR");
      }

      const rawJson: unknown = await response.json();
      const parsed = nmcEnvelopeSchema.safeParse(rawJson);
      if (!parsed.success) {
        recordCircuitFailure(Date.now());
        return this.fallbackVerify(regNo, council, ctx, "PROVIDER_ERROR");
      }

      resetCircuit();
      const records = extractNmcRecords(parsed.data);
      const first = records[0] ? toPublicDoctorItem(records[0]) : null;
      return {
        data: first,
        source: "nmc",
        degraded: false,
      };
    } catch {
      recordCircuitFailure(Date.now());
      const reason: FallbackReason = combined.timedOut()
        ? "PROVIDER_TIMEOUT"
        : "PROVIDER_ERROR";
      return this.fallbackVerify(regNo, council, ctx, reason);
    } finally {
      combined.cleanup();
    }
  }
}

export function getDoctorVerificationProvider(): DoctorVerificationProvider {
  const env = getServerEnv();
  if (env.NMC_API_URL) {
    return new NmcApiAdapter();
  }
  return new PostgresDoctorAdapter();
}
