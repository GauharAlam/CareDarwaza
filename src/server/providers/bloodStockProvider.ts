import { Prisma } from "@prisma/client";
import { z } from "zod";
import { findStateMeta } from "@/data/states-metadata";
import { getServerEnv } from "@/lib/env";
import { parseCellId } from "@/lib/geo/grid";
import { escapeLikePattern } from "@/lib/sql-utils";
import {
  BLOOD_GROUP_LABELS,
  bloodComponentInputSchema,
  bloodGroupInputSchema,
  stockStatusEnumSchema,
  type BloodComponentEnum,
  type BloodGroupEnum,
  type BloodQuery,
  type BloodStockItem,
  type FallbackReason,
} from "@/lib/validators";
import { getNationalSeedDataset } from "@/server/data/national-seed";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import type {
  BloodStockProvider,
  ProviderContext,
  ProviderResult,
} from "./types";

const STALE_THRESHOLD_MS = 6 * 60 * 60 * 1000;
const CIRCUIT_WINDOW_MS = 60_000;
const CIRCUIT_OPEN_MS = 60_000;
const CIRCUIT_FAILURE_THRESHOLD = 3;

interface CircuitBreakerState {
  failures: number[];
  openUntilMs: number;
}

const bloodCircuit: CircuitBreakerState = {
  failures: [],
  openUntilMs: 0,
};

function isCircuitOpen(nowMs: number): boolean {
  return bloodCircuit.openUntilMs > nowMs;
}

function recordCircuitFailure(nowMs: number): void {
  bloodCircuit.failures = bloodCircuit.failures.filter(
    (ts) => nowMs - ts <= CIRCUIT_WINDOW_MS,
  );
  bloodCircuit.failures.push(nowMs);
  if (bloodCircuit.failures.length >= CIRCUIT_FAILURE_THRESHOLD) {
    bloodCircuit.openUntilMs = nowMs + CIRCUIT_OPEN_MS;
    bloodCircuit.failures = [];
  }
}

function resetCircuit(): void {
  bloodCircuit.failures = [];
  bloodCircuit.openUntilMs = 0;
}

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) *
      Math.cos(lat2 * toRad) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((6371 * c).toFixed(2));
}

function deriveStatus(
  units: number,
): "AVAILABLE" | "LOW" | "CRITICAL" | "UNAVAILABLE" {
  if (units <= 0) return "UNAVAILABLE";
  if (units <= 3) return "CRITICAL";
  if (units <= 8) return "LOW";
  return "AVAILABLE";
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

function filterAndPaginateItems(
  items: BloodStockItem[],
  query: BloodQuery,
): { pageItems: BloodStockItem[]; total: number } {
  const nowMs = Date.now();
  const stateFilter = resolveStateFilterName(query.state)?.toLowerCase() ?? null;
  const districtFilter = query.district?.trim().toLowerCase() ?? null;
  const needle = query.q?.trim().toLowerCase() ?? null;
  const cellBounds = query.cellId ? parseCellId(query.cellId) : null;
  const hasGeo = query.lat !== undefined && query.lng !== undefined;

  const filtered: BloodStockItem[] = [];
  for (const raw of items) {
    if (query.group && raw.bloodGroup !== query.group) continue;
    if (query.component && raw.component !== query.component) continue;
    if (query.inStockOnly && raw.unitsAvailable <= 0) continue;
    if (stateFilter && raw.state.toLowerCase() !== stateFilter) continue;
    if (districtFilter && !raw.district.toLowerCase().includes(districtFilter)) {
      continue;
    }

    if (cellBounds) {
      const inLat =
        raw.latitude >= cellBounds.centerLat - cellBounds.halfLatDeg &&
        raw.latitude < cellBounds.centerLat + cellBounds.halfLatDeg;
      const inLng =
        raw.longitude >= cellBounds.centerLng - cellBounds.halfLngDeg &&
        raw.longitude < cellBounds.centerLng + cellBounds.halfLngDeg;
      if (!inLat || !inLng) continue;
    }

    if (needle) {
      const haystack = `${raw.name} ${raw.nameHi} ${raw.city} ${raw.district} ${raw.state} ${raw.pincode}`.toLowerCase();
      if (!haystack.includes(needle)) continue;
    }

    let distanceKm = raw.distanceKm;
    if (hasGeo && query.lat !== undefined && query.lng !== undefined) {
      distanceKm = haversineKm(query.lat, query.lng, raw.latitude, raw.longitude);
      if (distanceKm > query.radiusKm) continue;
    }

    const updatedMs = Date.parse(raw.lastUpdatedAt);
    filtered.push({
      ...raw,
      distanceKm,
      isStale: Number.isFinite(updatedMs)
        ? nowMs - updatedMs > STALE_THRESHOLD_MS
        : true,
    });
  }

  const sortMode = query.sort ?? (hasGeo ? "distance" : "units");
  filtered.sort((a, b) => {
    if (sortMode === "distance") {
      const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
      const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
      return da - db || b.unitsAvailable - a.unitsAvailable;
    }
    if (sortMode === "freshness") {
      return Date.parse(b.lastUpdatedAt) - Date.parse(a.lastUpdatedAt);
    }
    return (
      b.unitsAvailable - a.unitsAvailable ||
      Date.parse(b.lastUpdatedAt) - Date.parse(a.lastUpdatedAt)
    );
  });

  const total = filtered.length;
  const offset = (query.page - 1) * query.limit;
  return {
    pageItems: filtered.slice(offset, offset + query.limit),
    total,
  };
}

function queryDemoBloodStock(query: BloodQuery): {
  items: BloodStockItem[];
  total: number;
} {
  const seed = getNationalSeedDataset();
  const centreById = new Map(seed.bloodCentres.map((c) => [c.id, c]));
  const facilitySlugById = new Map(seed.facilities.map((f) => [f.id, f.slug]));
  const nowMs = Date.now();

  const items: BloodStockItem[] = [];
  for (const stk of seed.bloodStocks) {
    const centre = centreById.get(stk.bloodCentreId);
    if (!centre) continue;

    const updatedMs = Date.parse(stk.lastUpdatedAt);
    items.push({
      inventoryId: stk.id,
      bloodCentreId: centre.id,
      bloodCentreSlug: centre.slug,
      facilityId: centre.facilityId,
      facilitySlug: centre.facilityId
        ? (facilitySlugById.get(centre.facilityId) ?? null)
        : null,
      name: centre.name,
      nameHi: centre.nameHi,
      category: centre.category,
      city: centre.city,
      district: centre.district,
      state: centre.state,
      pincode: centre.pincode,
      phone: centre.phone,
      emergencyPhone: centre.emergencyPhone,
      latitude: centre.latitude,
      longitude: centre.longitude,
      distanceKm: null,
      is24x7: centre.is24x7,
      isVerified: centre.isVerified,
      bloodGroup: stk.bloodGroup,
      bloodGroupLabel: BLOOD_GROUP_LABELS[stk.bloodGroup],
      component: stk.component,
      componentSubtype: stk.componentSubtype,
      unitsAvailable: stk.unitsAvailable,
      status: stk.status,
      isStale: nowMs - updatedMs > STALE_THRESHOLD_MS,
      source: "demo",
      lastUpdatedAt: stk.lastUpdatedAt,
    });
  }

  const { pageItems, total } = filterAndPaginateItems(items, query);
  return { items: pageItems, total };
}

interface BloodStockRow {
  inventory_id: string;
  blood_centre_id: string;
  blood_centre_slug: string;
  facility_id: string | null;
  facility_slug: string | null;
  name: string;
  name_hi: string;
  category: BloodStockItem["category"];
  city: string;
  district: string;
  state: string;
  pincode: string;
  phone: string;
  emergency_phone: string | null;
  latitude: number;
  longitude: number;
  distance_km: number | null;
  is_24x7: boolean;
  is_verified: boolean;
  blood_group: BloodGroupEnum;
  component: BloodComponentEnum;
  component_subtype: string | null;
  units_available: number;
  status: BloodStockItem["status"];
  source: string;
  last_updated_at: Date;
}

interface CountRow {
  total: bigint;
}

export class PostgresBloodStockAdapter implements BloodStockProvider {
  public readonly name = "postgres" as const;

  async fetchBloodStock(
    query: BloodQuery,
    _ctx: ProviderContext,
  ): Promise<ProviderResult<BloodStockItem[]>> {
    const prisma = getPrismaClient();
    if (!prisma) {
      if (canUseDemoFallback()) {
        const demo = queryDemoBloodStock(query);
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
      if (query.group) {
        conditions.push(
          Prisma.sql`bs."blood_group" = ${query.group}::"BloodGroup"`,
        );
      }
      if (query.component) {
        conditions.push(
          Prisma.sql`bs."component" = ${query.component}::"BloodComponent"`,
        );
      }
      if (query.inStockOnly) {
        conditions.push(Prisma.sql`bs."units_available" > 0`);
      }

      const resolvedState = resolveStateFilterName(query.state);
      if (resolvedState) {
        conditions.push(
          Prisma.sql`LOWER(bc."state") = LOWER(${resolvedState})`,
        );
      }
      if (query.district) {
        const pattern = `%${escapeLikePattern(query.district.trim())}%`;
        conditions.push(Prisma.sql`bc."district" ILIKE ${pattern} ESCAPE '\\'`);
      }
      if (query.cellId) {
        const bounds = parseCellId(query.cellId);
        if (bounds) {
          conditions.push(
            Prisma.sql`bc."latitude" >= ${bounds.centerLat - bounds.halfLatDeg}`,
            Prisma.sql`bc."latitude" < ${bounds.centerLat + bounds.halfLatDeg}`,
            Prisma.sql`bc."longitude" >= ${bounds.centerLng - bounds.halfLngDeg}`,
            Prisma.sql`bc."longitude" < ${bounds.centerLng + bounds.halfLngDeg}`,
          );
        }
      }
      if (query.q) {
        const term = query.q.trim();
        const pattern = `%${escapeLikePattern(term)}%`;
        conditions.push(
          Prisma.sql`(
            bc."name" ILIKE ${pattern} ESCAPE '\\'
            OR bc."name_hi" ILIKE ${pattern} ESCAPE '\\'
            OR bc."city" ILIKE ${pattern} ESCAPE '\\'
            OR bc."district" ILIKE ${pattern} ESCAPE '\\'
            OR bc."pincode" = ${term}
            OR bc."name" % ${term}
          )`,
        );
      }

      const hasGeo = query.lat !== undefined && query.lng !== undefined;
      if (hasGeo && query.lat !== undefined && query.lng !== undefined) {
        conditions.push(
          Prisma.sql`ST_DWithin(
            bc."geom",
            ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography,
            ${query.radiusKm * 1000}
          )`,
        );
      }

      const whereSql = Prisma.join(conditions, " AND ");
      const distanceSelect =
        hasGeo && query.lat !== undefined && query.lng !== undefined
          ? Prisma.sql`ROUND((ST_Distance(
              bc."geom",
              ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography
            ) / 1000.0)::numeric, 2)::double precision`
          : Prisma.sql`NULL::double precision`;

      const sortMode = query.sort ?? (hasGeo ? "distance" : "units");
      const orderSql =
        sortMode === "distance" && hasGeo
          ? Prisma.sql`distance_km ASC NULLS LAST, bs."units_available" DESC`
          : sortMode === "freshness"
            ? Prisma.sql`bs."last_updated_at" DESC, bs."units_available" DESC`
            : Prisma.sql`bs."units_available" DESC, bs."last_updated_at" DESC`;

      const offset = (query.page - 1) * query.limit;

      const [rows, countRows] = await Promise.all([
        prisma.$queryRaw<BloodStockRow[]>(Prisma.sql`
          SELECT
            bs."id" AS inventory_id,
            bc."id" AS blood_centre_id,
            bc."slug" AS blood_centre_slug,
            bc."facility_id" AS facility_id,
            f."slug" AS facility_slug,
            bc."name" AS name,
            bc."name_hi" AS name_hi,
            bc."category" AS category,
            bc."city" AS city,
            bc."district" AS district,
            bc."state" AS state,
            bc."pincode" AS pincode,
            bc."phone" AS phone,
            bc."emergency_phone" AS emergency_phone,
            bc."latitude" AS latitude,
            bc."longitude" AS longitude,
            ${distanceSelect} AS distance_km,
            bc."is_24x7" AS is_24x7,
            bc."is_verified" AS is_verified,
            bs."blood_group" AS blood_group,
            bs."component" AS component,
            bs."component_subtype" AS component_subtype,
            bs."units_available" AS units_available,
            bs."status" AS status,
            bs."source" AS source,
            bs."last_updated_at" AS last_updated_at
          FROM "blood_stock" bs
          INNER JOIN "blood_centres" bc ON bc."id" = bs."blood_centre_id"
          LEFT JOIN "facilities" f ON f."id" = bc."facility_id"
          WHERE ${whereSql}
          ORDER BY ${orderSql}
          LIMIT ${query.limit} OFFSET ${offset}
        `),
        prisma.$queryRaw<CountRow[]>(Prisma.sql`
          SELECT COUNT(*)::bigint AS total
          FROM "blood_stock" bs
          INNER JOIN "blood_centres" bc ON bc."id" = bs."blood_centre_id"
          WHERE ${whereSql}
        `),
      ]);

      const nowMs = Date.now();
      const items: BloodStockItem[] = rows.map((row) => {
        const updatedIso = row.last_updated_at.toISOString();
        return {
          inventoryId: row.inventory_id,
          bloodCentreId: row.blood_centre_id,
          bloodCentreSlug: row.blood_centre_slug,
          facilityId: row.facility_id,
          facilitySlug: row.facility_slug,
          name: row.name,
          nameHi: row.name_hi,
          category: row.category,
          city: row.city,
          district: row.district,
          state: row.state,
          pincode: row.pincode,
          phone: row.phone,
          emergencyPhone: row.emergency_phone,
          latitude: row.latitude,
          longitude: row.longitude,
          distanceKm: row.distance_km,
          is24x7: row.is_24x7,
          isVerified: row.is_verified,
          bloodGroup: row.blood_group,
          bloodGroupLabel: BLOOD_GROUP_LABELS[row.blood_group],
          component: row.component,
          componentSubtype: row.component_subtype,
          unitsAvailable: row.units_available,
          status: row.status,
          isStale: nowMs - row.last_updated_at.getTime() > STALE_THRESHOLD_MS,
          source: row.source,
          lastUpdatedAt: updatedIso,
        };
      });

      const total = Number(countRows[0]?.total ?? 0n);
      return {
        data: items,
        source: "postgres",
        degraded: false,
        total,
      };
    } catch {
      if (canUseDemoFallback()) {
        const demo = queryDemoBloodStock(query);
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
}

/**
 * Zod schema validating upstream e-RaktKosh blood stock records.
 * Maps component aliases (e.g., FFP -> PLASMA, RBC -> PRBC, RDP/SDP -> PLATELETS)
 * and blood group labels (A+ -> A_POS) via shared validator schemas.
 */
const eRaktKoshRecordSchema = z.object({
  id: z.string().min(1).optional(),
  inventoryId: z.string().min(1).optional(),
  bloodCentreId: z.string().min(1),
  bloodCentreSlug: z.string().min(1).optional(),
  facilityId: z.string().nullable().optional(),
  facilitySlug: z.string().nullable().optional(),
  name: z.string().min(1),
  nameHi: z.string().min(1).optional(),
  category: z
    .enum([
      "GOVERNMENT",
      "PRIVATE",
      "RED_CROSS",
      "CHARITABLE",
      "HOSPITAL_ATTACHED",
    ])
    .optional(),
  city: z.string().min(1),
  district: z.string().min(1),
  state: z.string().min(1),
  pincode: z.string().regex(/^[1-9][0-9]{5}$/),
  phone: z.string().min(1),
  emergencyPhone: z.string().nullable().optional(),
  latitude: z.coerce.number().finite().min(6.5).max(37.5),
  longitude: z.coerce.number().finite().min(68.0).max(97.5),
  is24x7: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  bloodGroup: bloodGroupInputSchema,
  component: bloodComponentInputSchema,
  componentSubtype: z.string().nullable().optional(),
  unitsAvailable: z.coerce.number().int().nonnegative(),
  status: stockStatusEnumSchema.optional(),
  lastUpdatedAt: z.string().datetime().optional(),
});

const eRaktKoshEnvelopeSchema = z.union([
  z.array(eRaktKoshRecordSchema),
  z.object({ items: z.array(eRaktKoshRecordSchema) }),
  z.object({ records: z.array(eRaktKoshRecordSchema) }),
  z.object({ data: z.array(eRaktKoshRecordSchema) }),
]);

function extractRecords(
  parsed: z.infer<typeof eRaktKoshEnvelopeSchema>,
): Array<z.infer<typeof eRaktKoshRecordSchema>> {
  if (Array.isArray(parsed)) return parsed;
  if ("items" in parsed) return parsed.items;
  if ("records" in parsed) return parsed.records;
  return parsed.data;
}

export class ERaktKoshAdapter implements BloodStockProvider {
  public readonly name = "eraktkosh" as const;
  private readonly fallback: PostgresBloodStockAdapter;

  constructor(fallback = new PostgresBloodStockAdapter()) {
    this.fallback = fallback;
  }

  private async fallbackWithReason(
    query: BloodQuery,
    ctx: ProviderContext,
    reason: FallbackReason,
  ): Promise<ProviderResult<BloodStockItem[]>> {
    const res = await this.fallback.fetchBloodStock(query, ctx);
    return {
      ...res,
      degraded: true,
      fallbackReason: reason,
    };
  }

  async fetchBloodStock(
    query: BloodQuery,
    ctx: ProviderContext,
  ): Promise<ProviderResult<BloodStockItem[]>> {
    const env = getServerEnv();
    if (!env.GOV_BLOOD_API_URL) {
      return this.fallbackWithReason(query, ctx, "PROVIDER_UNCONFIGURED");
    }

    const nowMs = Date.now();
    if (isCircuitOpen(nowMs)) {
      return this.fallbackWithReason(query, ctx, "PROVIDER_CIRCUIT_OPEN");
    }

    const url = new URL(env.GOV_BLOOD_API_URL);
    if (query.group) url.searchParams.set("group", query.group);
    if (query.component) url.searchParams.set("component", query.component);
    if (query.state) url.searchParams.set("state", query.state);
    if (query.district) url.searchParams.set("district", query.district);
    if (query.q) url.searchParams.set("q", query.q);
    if (query.lat !== undefined && query.lng !== undefined) {
      url.searchParams.set("lat", String(query.lat));
      url.searchParams.set("lng", String(query.lng));
      url.searchParams.set("radiusKm", String(query.radiusKm));
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Request-Id": ctx.requestId,
    };
    const apiKey = env.GOV_BLOOD_API_KEY ?? env.ERAKTKOSH_API_KEY;
    if (apiKey) {
      headers["x-api-key"] = apiKey;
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
        return this.fallbackWithReason(query, ctx, "PROVIDER_ERROR");
      }

      const rawJson: unknown = await response.json();
      const parsed = eRaktKoshEnvelopeSchema.safeParse(rawJson);
      if (!parsed.success) {
        recordCircuitFailure(Date.now());
        return this.fallbackWithReason(query, ctx, "PROVIDER_ERROR");
      }

      resetCircuit();

      const nowIso = new Date().toISOString();
      const normalized: BloodStockItem[] = extractRecords(parsed.data).map(
        (rec, idx) => {
          const updatedAt = rec.lastUpdatedAt ?? nowIso;
          const updatedMs = Date.parse(updatedAt);
          const slug =
            rec.bloodCentreSlug ??
            rec.name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "");
          return {
            inventoryId:
              rec.inventoryId ??
              rec.id ??
              `erk_${rec.bloodCentreId}_${rec.bloodGroup}_${rec.component}_${idx}`,
            bloodCentreId: rec.bloodCentreId,
            bloodCentreSlug: slug || rec.bloodCentreId,
            facilityId: rec.facilityId ?? null,
            facilitySlug: rec.facilitySlug ?? null,
            name: rec.name,
            nameHi: rec.nameHi ?? rec.name,
            category: rec.category ?? "GOVERNMENT",
            city: rec.city,
            district: rec.district,
            state: rec.state,
            pincode: rec.pincode,
            phone: rec.phone,
            emergencyPhone: rec.emergencyPhone ?? null,
            latitude: rec.latitude,
            longitude: rec.longitude,
            distanceKm: null,
            is24x7: rec.is24x7 ?? true,
            isVerified: rec.isVerified ?? true,
            bloodGroup: rec.bloodGroup,
            bloodGroupLabel: BLOOD_GROUP_LABELS[rec.bloodGroup],
            component: rec.component,
            componentSubtype: rec.componentSubtype ?? null,
            unitsAvailable: rec.unitsAvailable,
            status: rec.status ?? deriveStatus(rec.unitsAvailable),
            isStale: Number.isFinite(updatedMs)
              ? Date.now() - updatedMs > STALE_THRESHOLD_MS
              : false,
            source: "eraktkosh",
            lastUpdatedAt: updatedAt,
          };
        },
      );

      const { pageItems, total } = filterAndPaginateItems(normalized, query);
      return {
        data: pageItems,
        source: "eraktkosh",
        degraded: false,
        total,
      };
    } catch {
      recordCircuitFailure(Date.now());
      const reason: FallbackReason = combined.timedOut()
        ? "PROVIDER_TIMEOUT"
        : "PROVIDER_ERROR";
      return this.fallbackWithReason(query, ctx, reason);
    } finally {
      combined.cleanup();
    }
  }
}

export function getBloodStockProvider(): BloodStockProvider {
  const env = getServerEnv();
  if (env.GOV_BLOOD_API_URL) {
    return new ERaktKoshAdapter();
  }
  return new PostgresBloodStockAdapter();
}
