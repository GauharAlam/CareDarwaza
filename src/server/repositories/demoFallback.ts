import crypto from "node:crypto";
import {
  INDIA_STATES_AND_UTS,
  findStateMeta,
  type IndiaDistrictMeta,
  type IndiaStateMeta,
} from "@/data/states-metadata";
import {
  CELL_SIZE_KM,
  INDIA_BOUNDS,
  isWithinIndiaBounds,
  parseCellId,
} from "@/lib/geo/grid";
import {
  BLOOD_GROUP_LABELS,
  mapGridDataSchema,
  type BloodQuery,
  type BloodStockItem,
  type DistrictItem,
  type DoctorItem,
  type DoctorsQuery,
  type FacilitiesQuery,
  type FacilityFilterChip,
  type FacilitySummary,
  type LocationsQuery,
  type MapGridCellDto,
  type MapGridQuery,
  type StateItem,
  type StatsSummaryData,
} from "@/lib/validators";
import type { z } from "zod";
import {
  getNationalSeedDataset,
  type SeedBloodCentre,
  type SeedBloodStock,
  type SeedDoctor,
  type SeedFacility,
  type SeedMapGridCell,
} from "@/server/data/national-seed";

export type FacilitiesData = {
  items: FacilitySummary[];
  appliedCellId: string | null;
};

export type FacilityDetailData = z.infer<
  typeof import("@/lib/validators").facilityDetailDataSchema
>;

export type BloodData = {
  items: BloodStockItem[];
  summary: {
    totalCentres: number;
    totalUnits: number;
    newestUpdateAt: string | null;
    staleCount: number;
  };
};

export type MapGridData = z.infer<typeof mapGridDataSchema>;

export type LocationsData = {
  states: StateItem[];
  districts: DistrictItem[];
};

export const CACHE_TTLS = {
  statsSummary: 300,
  locations: 3600,
  mapGridUnfiltered: 600,
  mapGridFiltered: 120,
  facilities: 60,
  facilityDetail: 120,
  blood: 60,
  doctors: 300,
} as const;

export const BLOOD_STALE_THRESHOLD_MS = 6 * 60 * 60 * 1000;
export const MAX_GRID_CELLS = 6000;

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG_EQ = 111.32;
export const GRID_D_LAT = CELL_SIZE_KM / KM_PER_DEG_LAT;
export const GRID_KM_PER_DEG_LNG_EQ = KM_PER_DEG_LNG_EQ;

export class DatabaseUnavailableError extends Error {
  constructor(message = "Database is temporarily unavailable.") {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

export function isDatabaseUnavailableError(error: unknown): boolean {
  if (error instanceof DatabaseUnavailableError) return true;
  if (!(error instanceof Error)) return false;

  if (
    error.name === "PrismaClientInitializationError" ||
    error.name === "PrismaClientRustPanicError"
  ) {
    return true;
  }

  const maybeCode = (error as { code?: unknown }).code;
  if (typeof maybeCode === "string") {
    const connCodes = new Set([
      "P1000",
      "P1001",
      "P1002",
      "P1003",
      "P1008",
      "P1010",
      "P1017",
      "P2021",
      "P2022",
      "ECONNREFUSED",
      "ETIMEDOUT",
      "ENOTFOUND",
      "ECONNRESET",
    ]);
    if (connCodes.has(maybeCode)) return true;
  }

  const msg = error.message.toLowerCase();
  return (
    msg.includes("can't reach database server") ||
    msg.includes("connection refused") ||
    msg.includes("connection timed out") ||
    msg.includes("db_ping_timeout") ||
    msg.includes("does not exist") ||
    msg.includes("prisma client did not initialize")
  );
}

export function hashCacheKey(parts: Record<string, unknown>): string {
  const sortedEntries = Object.keys(parts)
    .sort()
    .map((key) => [key, parts[key]] as const);
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(sortedEntries))
    .digest("hex")
    .slice(0, 16);
}

export function escapeLikePattern(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

export function toIsoString(
  value: Date | string | null | undefined,
): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function isBloodStockStale(lastUpdatedAt: Date | string): boolean {
  const ts =
    lastUpdatedAt instanceof Date
      ? lastUpdatedAt.getTime()
      : new Date(lastUpdatedAt).getTime();
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts > BLOOD_STALE_THRESHOLD_MS;
}

export interface ExactCellBounds {
  latIdx: number;
  lngIdx: number;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export function getExactCellBounds(cellId: string): ExactCellBounds | null {
  const parsed = parseCellId(cellId);
  if (!parsed) return null;
  const minLat = parsed.latIdx * GRID_D_LAT;
  const maxLat = (parsed.latIdx + 1) * GRID_D_LAT;
  const exactCenterLat = (parsed.latIdx + 0.5) * GRID_D_LAT;
  const kmPerDegLng = Math.max(
    KM_PER_DEG_LNG_EQ * Math.cos((exactCenterLat * Math.PI) / 180),
    10.0,
  );
  const dLng = CELL_SIZE_KM / kmPerDegLng;
  return {
    latIdx: parsed.latIdx,
    lngIdx: parsed.lngIdx,
    minLat,
    maxLat,
    minLng: parsed.lngIdx * dLng,
    maxLng: (parsed.lngIdx + 1) * dLng,
  };
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const km = 6371.0 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(km * 100) / 100;
}

export function resolveStateMatchTerms(stateInput: string): string[] {
  const trimmed = stateInput.trim();
  const meta = findStateMeta(trimmed);
  if (!meta) return [trimmed.toLowerCase()];
  return Array.from(
    new Set([
      meta.code.toLowerCase(),
      meta.nameEn.toLowerCase(),
      meta.nameHi.toLowerCase(),
    ]),
  );
}

const DISTRICT_LOOKUP: ReadonlyMap<string, IndiaDistrictMeta> = (() => {
  const map = new Map<string, IndiaDistrictMeta>();
  for (const state of INDIA_STATES_AND_UTS) {
    for (const d of state.districts) {
      map.set(d.code.toLowerCase(), d);
      map.set(d.nameEn.toLowerCase(), d);
      map.set(d.nameHi.toLowerCase(), d);
    }
  }
  return map;
})();

export function resolveDistrictMeta(
  districtInput: string,
): IndiaDistrictMeta | null {
  return DISTRICT_LOOKUP.get(districtInput.trim().toLowerCase()) ?? null;
}

export function resolveDistrictMatchTerms(districtInput: string): string[] {
  const trimmed = districtInput.trim();
  const meta = resolveDistrictMeta(trimmed);
  if (!meta) return [trimmed.toLowerCase()];
  return Array.from(
    new Set([
      meta.code.toLowerCase(),
      meta.nameEn.toLowerCase(),
      meta.nameHi.toLowerCase(),
    ]),
  );
}

export function resolveDistrictHi(districtName: string): string {
  const meta = resolveDistrictMeta(districtName);
  return meta ? meta.nameHi : districtName;
}

export function stateMatchesFilter(
  candidateState: string,
  stateFilter: string | undefined,
): boolean {
  if (!stateFilter) return true;
  const needleTerms = resolveStateMatchTerms(stateFilter);
  const candidateMeta = findStateMeta(candidateState);
  const candidateLower = candidateState.trim().toLowerCase();
  return (
    needleTerms.includes(candidateLower) ||
    (candidateMeta !== null &&
      (needleTerms.includes(candidateMeta.code.toLowerCase()) ||
        needleTerms.includes(candidateMeta.nameEn.toLowerCase())))
  );
}

export function districtMatchesFilter(
  candidateDistrict: string,
  districtFilter: string | undefined,
): boolean {
  if (!districtFilter) return true;
  const terms = resolveDistrictMatchTerms(districtFilter);
  const lower = candidateDistrict.trim().toLowerCase();
  return terms.some((t) => lower === t || lower.includes(t));
}

export function quantizeBoundsForCache(bounds: {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}) {
  const floorHalf = (v: number) => Math.floor(v * 2) / 2;
  const ceilHalf = (v: number) => Math.ceil(v * 2) / 2;
  return {
    minLat: Math.max(INDIA_BOUNDS.minLat, floorHalf(bounds.minLat)),
    maxLat: Math.min(INDIA_BOUNDS.maxLat, ceilHalf(bounds.maxLat)),
    minLng: Math.max(INDIA_BOUNDS.minLng, floorHalf(bounds.minLng)),
    maxLng: Math.min(INDIA_BOUNDS.maxLng, ceilHalf(bounds.maxLng)),
  };
}

function facilityMatchesChip(f: SeedFacility, chip: FacilityFilterChip): boolean {
  switch (chip) {
    case "emergency":
      return f.hasEmergency;
    case "icu":
      return f.hasIcu;
    case "blood":
      return f.hasBloodBank;
    case "delivery":
      return f.hasDelivery;
    case "sick_child":
      return f.hasPediatrics;
    case "dialysis":
      return f.hasDialysis;
  }
}

function mapSeedFacilityToSummary(
  f: SeedFacility,
  distanceKm: number | null,
): FacilitySummary {
  return {
    id: f.id,
    slug: f.slug,
    name: f.name,
    nameHi: f.nameHi,
    facilityType: f.facilityType,
    addressEn: f.addressEn,
    addressHi: f.addressHi,
    city: f.city,
    district: f.district,
    state: f.state,
    pincode: f.pincode,
    latitude: f.latitude,
    longitude: f.longitude,
    distanceKm,
    phone: f.phone,
    emergencyPhone: f.emergencyPhone ?? null,
    isVerified: f.isVerified,
    ayushmanEmpaneled: f.ayushmanEmpaneled,
    capabilities: {
      hasEmergency: f.hasEmergency,
      hasIcu: f.hasIcu,
      hasBloodBank: f.hasBloodBank,
      hasDelivery: f.hasDelivery,
      hasPediatrics: f.hasPediatrics,
      hasDialysis: f.hasDialysis,
      is24x7: f.is24x7,
    },
    schemes: [...f.schemes],
    specialties: [...f.specialties],
    totalBeds: f.totalBeds,
    icuBeds: f.icuBeds,
    source: f.source,
    lastVerifiedAt: toIsoString(f.verifiedAt),
  };
}

function latestIso(values: ReadonlyArray<Date | string | null | undefined>): string | null {
  let latestMs = -1;
  let latestStr: string | null = null;
  for (const val of values) {
    const iso = toIsoString(val);
    if (!iso) continue;
    const ms = new Date(iso).getTime();
    if (ms > latestMs) {
      latestMs = ms;
      latestStr = iso;
    }
  }
  return latestStr;
}

export function queryDemoFacilities(query: FacilitiesQuery): {
  data: FacilitiesData;
  total: number;
  lastSyncedAt: string | null;
} {
  const dataset = getNationalSeedDataset();
  const hasGps = query.lat !== undefined && query.lng !== undefined;
  const radiusKm = query.radiusKm ?? 25;
  const cellBounds = query.cellId ? getExactCellBounds(query.cellId) : null;
  const qLower = query.q?.toLowerCase();

  const matches: Array<{ facility: SeedFacility; distanceKm: number | null; score: number }> = [];

  for (const f of dataset.facilities) {
    if (!stateMatchesFilter(f.state, query.state)) continue;
    if (!districtMatchesFilter(f.district, query.district)) continue;
    if (query.facilityType && f.facilityType !== query.facilityType) continue;
    if (query.ayushmanOnly && !f.ayushmanEmpaneled) continue;
    if (query.verifiedOnly && !f.isVerified) continue;
    if (query.filters.some((chip) => !facilityMatchesChip(f, chip))) continue;

    if (cellBounds) {
      if (
        f.latitude < cellBounds.minLat ||
        f.latitude >= cellBounds.maxLat ||
        f.longitude < cellBounds.minLng ||
        f.longitude >= cellBounds.maxLng
      ) {
        continue;
      }
    }

    let distanceKm: number | null = null;
    if (hasGps && query.lat !== undefined && query.lng !== undefined) {
      distanceKm = haversineKm(query.lat, query.lng, f.latitude, f.longitude);
      if (distanceKm > radiusKm) continue;
    }

    let score = 0;
    if (qLower) {
      const nameL = f.name.toLowerCase();
      const nameHiL = f.nameHi.toLowerCase();
      const cityL = f.city.toLowerCase();
      const districtL = f.district.toLowerCase();
      const stateL = f.state.toLowerCase();
      const combined = `${nameL} ${nameHiL} ${cityL} ${districtL} ${stateL} ${f.pincode} ${f.specialties.join(" ").toLowerCase()}`;
      const tokens = qLower.split(/\s+/).filter((t) => t.length > 0);
      const matchesPhrase = combined.includes(qLower);
      const matchesAllTokens =
        tokens.length > 0 && tokens.every((tok) => combined.includes(tok));
      if (!matchesPhrase && !matchesAllTokens) continue;
      if (nameL.startsWith(qLower)) score += 4;
      else if (nameL.includes(qLower)) score += 3;
      else if (matchesAllTokens) score += 2;
      if (f.pincode === qLower) score += 4;
      if (cityL === qLower || districtL === qLower) score += 2;
    }

    matches.push({ facility: f, distanceKm, score });
  }

  const effectiveSort = query.sort ?? (hasGps ? "distance" : "relevance");
  matches.sort((a, b) => {
    switch (effectiveSort) {
      case "distance":
        return (
          (a.distanceKm ?? Number.MAX_SAFE_INTEGER) -
            (b.distanceKm ?? Number.MAX_SAFE_INTEGER) ||
          Number(b.facility.isVerified) - Number(a.facility.isVerified)
        );
      case "verified":
        return (
          Number(b.facility.isVerified) - Number(a.facility.isVerified) ||
          b.facility.totalBeds - a.facility.totalBeds
        );
      case "beds":
        return (
          b.facility.totalBeds - a.facility.totalBeds ||
          Number(b.facility.isVerified) - Number(a.facility.isVerified)
        );
      case "relevance":
      default:
        return (
          b.score - a.score ||
          Number(b.facility.isVerified) - Number(a.facility.isVerified) ||
          b.facility.totalBeds - a.facility.totalBeds
        );
    }
  });

  const total = matches.length;
  const start = (query.page - 1) * query.limit;
  const pageSlice = matches.slice(start, start + query.limit);

  return {
    data: {
      items: pageSlice.map((entry) =>
        mapSeedFacilityToSummary(entry.facility, entry.distanceKm),
      ),
      appliedCellId: query.cellId ?? null,
    },
    total,
    lastSyncedAt: latestIso(dataset.facilities.map((f) => f.ingestedAt)),
  };
}

export function queryDemoFacilityDetail(idOrSlug: string): {
  data: FacilityDetailData | null;
  lastSyncedAt: string | null;
} {
  const dataset = getNationalSeedDataset();
  const needle = idOrSlug.trim().toLowerCase();
  const facility = dataset.facilities.find(
    (f) => f.id.toLowerCase() === needle || f.slug.toLowerCase() === needle,
  );
  if (!facility) {
    return { data: null, lastSyncedAt: null };
  }

  const linkedCentres = dataset.bloodCentres.filter(
    (bc) => bc.facilityId === facility.id,
  );
  const centreById = new Map<string, SeedBloodCentre>(
    linkedCentres.map((bc) => [bc.id, bc]),
  );

  const bloodInventory = dataset.bloodStocks
    .filter((s) => centreById.has(s.bloodCentreId))
    .map((s) => {
      const centre = centreById.get(s.bloodCentreId)!;
      return {
        bloodCentreId: centre.id,
        bloodCentreName: centre.name,
        bloodCentreNameHi: centre.nameHi,
        bloodGroup: s.bloodGroup,
        label: BLOOD_GROUP_LABELS[s.bloodGroup],
        component: s.component,
        componentSubtype: s.componentSubtype ?? null,
        unitsAvailable: s.unitsAvailable,
        status: s.status,
        source: s.source,
        lastUpdatedAt: toIsoString(s.lastUpdatedAt) ?? new Date().toISOString(),
      };
    });

  const doctors = dataset.doctors
    .filter((d) => d.facilityId === facility.id)
    .map((d) => ({
      id: d.id,
      fullName: d.fullName,
      fullNameHi: d.fullNameHi ?? null,
      specialty: d.specialty,
      specialtyHi: d.specialtyHi ?? null,
      registrationNumber: d.registrationNumber,
      councilCode: d.councilCode,
      verificationStatus: d.verificationStatus,
      roleEn: d.roleEn ?? null,
      roleHi: d.roleHi ?? null,
    }));

  const nearbyFacilities = dataset.facilities
    .filter((other) => other.id !== facility.id)
    .map((other) => ({
      other,
      distanceKm: haversineKm(
        facility.latitude,
        facility.longitude,
        other.latitude,
        other.longitude,
      ),
    }))
    .filter((entry) => entry.distanceKm <= 250)
    .sort(
      (a, b) =>
        a.distanceKm - b.distanceKm ||
        Number(b.other.hasEmergency) - Number(a.other.hasEmergency) ||
        Number(b.other.isVerified) - Number(a.other.isVerified),
    )
    .slice(0, 6)
    .map(({ other, distanceKm }) => ({
      id: other.id,
      slug: other.slug,
      name: other.name,
      nameHi: other.nameHi,
      distanceKm,
      isVerified: other.isVerified,
      hasBloodBank: other.hasBloodBank,
      hasEmergency: other.hasEmergency,
    }));

  const summary = mapSeedFacilityToSummary(facility, null);
  return {
    data: {
      facility: {
        ...summary,
        hfrId: facility.hfrId ?? null,
        taglineEn: facility.taglineEn ?? null,
        taglineHi: facility.taglineHi ?? null,
        website: facility.website ?? null,
        abdmIntegrated: facility.abdmIntegrated,
        ventilators: facility.ventilators,
        rating: facility.rating ?? null,
        provenance: {
          source: facility.source,
          sourceDatasetId: facility.sourceDatasetId ?? null,
          license: facility.license,
          ingestedAt: toIsoString(facility.ingestedAt) ?? new Date().toISOString(),
        },
      },
      bloodInventory,
      doctors,
      nearbyFacilities,
    },
    lastSyncedAt: toIsoString(facility.ingestedAt),
  };
}

export function queryDemoBloodStock(query: BloodQuery): {
  data: BloodData;
  total: number;
  lastSyncedAt: string | null;
} {
  const dataset = getNationalSeedDataset();
  const centreById = new Map<string, SeedBloodCentre>(
    dataset.bloodCentres.map((bc) => [bc.id, bc]),
  );
  const facSlugById = new Map<string, string>(
    dataset.facilities.map((f) => [f.id, f.slug]),
  );
  const hasGps = query.lat !== undefined && query.lng !== undefined;
  const cellBounds = query.cellId ? getExactCellBounds(query.cellId) : null;
  const qLower = query.q?.toLowerCase();

  const items: BloodStockItem[] = [];
  const uniqueCentres = new Set<string>();
  let totalUnits = 0;
  let staleCount = 0;
  let newestMs = -1;
  let newestIso: string | null = null;

  for (const stock of dataset.bloodStocks as SeedBloodStock[]) {
    if (query.group && stock.bloodGroup !== query.group) continue;
    if (query.component && stock.component !== query.component) continue;
    if (query.inStockOnly && stock.unitsAvailable <= 0) continue;

    const centre = centreById.get(stock.bloodCentreId);
    if (!centre) continue;

    if (!stateMatchesFilter(centre.state, query.state)) continue;
    if (!districtMatchesFilter(centre.district, query.district)) continue;

    if (cellBounds) {
      if (
        centre.latitude < cellBounds.minLat ||
        centre.latitude >= cellBounds.maxLat ||
        centre.longitude < cellBounds.minLng ||
        centre.longitude >= cellBounds.maxLng
      ) {
        continue;
      }
    }

    let distanceKm: number | null = null;
    if (hasGps && query.lat !== undefined && query.lng !== undefined) {
      distanceKm = haversineKm(query.lat, query.lng, centre.latitude, centre.longitude);
      if (distanceKm > query.radiusKm) continue;
    }

    if (qLower) {
      const hit =
        centre.name.toLowerCase().includes(qLower) ||
        centre.nameHi.toLowerCase().includes(qLower) ||
        centre.city.toLowerCase().includes(qLower) ||
        centre.district.toLowerCase().includes(qLower) ||
        centre.state.toLowerCase().includes(qLower) ||
        centre.pincode.includes(qLower);
      if (!hit) continue;
    }

    const updatedIso = toIsoString(stock.lastUpdatedAt) ?? new Date().toISOString();
    const isStale = isBloodStockStale(updatedIso);
    const ms = new Date(updatedIso).getTime();
    if (ms > newestMs) {
      newestMs = ms;
      newestIso = updatedIso;
    }
    uniqueCentres.add(centre.id);
    totalUnits += stock.unitsAvailable;
    if (isStale) staleCount += 1;

    items.push({
      inventoryId: stock.id,
      bloodCentreId: centre.id,
      bloodCentreSlug: centre.slug,
      facilityId: centre.facilityId ?? null,
      facilitySlug: centre.facilityId
        ? (facSlugById.get(centre.facilityId) ?? null)
        : null,
      name: centre.name,
      nameHi: centre.nameHi,
      category: centre.category,
      city: centre.city,
      district: centre.district,
      state: centre.state,
      pincode: centre.pincode,
      phone: centre.phone,
      emergencyPhone: centre.emergencyPhone ?? null,
      latitude: centre.latitude,
      longitude: centre.longitude,
      distanceKm,
      is24x7: centre.is24x7,
      isVerified: centre.isVerified,
      bloodGroup: stock.bloodGroup,
      bloodGroupLabel: BLOOD_GROUP_LABELS[stock.bloodGroup],
      component: stock.component,
      componentSubtype: stock.componentSubtype ?? null,
      unitsAvailable: stock.unitsAvailable,
      status: stock.status,
      isStale,
      source: stock.source,
      lastUpdatedAt: updatedIso,
    });
  }

  const sortBy = query.sort ?? (hasGps ? "distance" : "units");
  items.sort((a, b) => {
    switch (sortBy) {
      case "distance":
        return (
          (a.distanceKm ?? Number.MAX_SAFE_INTEGER) -
            (b.distanceKm ?? Number.MAX_SAFE_INTEGER) ||
          b.unitsAvailable - a.unitsAvailable
        );
      case "freshness":
        return (
          new Date(b.lastUpdatedAt).getTime() - new Date(a.lastUpdatedAt).getTime() ||
          b.unitsAvailable - a.unitsAvailable
        );
      case "units":
      default:
        return (
          b.unitsAvailable - a.unitsAvailable ||
          new Date(b.lastUpdatedAt).getTime() - new Date(a.lastUpdatedAt).getTime()
        );
    }
  });

  const total = items.length;
  const start = (query.page - 1) * query.limit;

  return {
    data: {
      items: items.slice(start, start + query.limit),
      summary: {
        totalCentres: uniqueCentres.size,
        totalUnits,
        newestUpdateAt: newestIso,
        staleCount,
      },
    },
    total,
    lastSyncedAt: newestIso,
  };
}

export function queryDemoDoctors(query: DoctorsQuery): {
  items: DoctorItem[];
  total: number;
  lastSyncedAt: string | null;
} {
  const dataset = getNationalSeedDataset();
  const facById = new Map<string, SeedFacility>(
    dataset.facilities.map((f) => [f.id, f]),
  );
  const qLower = query.q?.toLowerCase();
  const regLower = query.regNo?.toLowerCase();
  const councilLower = query.council?.toLowerCase();
  const specialtyLower = query.specialty?.toLowerCase();
  const cityLower = query.city?.toLowerCase();

  const matches: DoctorItem[] = [];
  for (const d of dataset.doctors as SeedDoctor[]) {
    if (query.verifiedOnly && d.verificationStatus !== "VERIFIED") continue;
    if (councilLower && d.councilCode.toLowerCase() !== councilLower) continue;
    if (regLower && !d.registrationNumber.toLowerCase().includes(regLower)) continue;
    if (
      specialtyLower &&
      !d.specialty.toLowerCase().includes(specialtyLower) &&
      !(d.specialtyHi ?? "").toLowerCase().includes(specialtyLower)
    ) {
      continue;
    }
    if (cityLower && !d.city.toLowerCase().includes(cityLower)) continue;
    if (!stateMatchesFilter(d.state, query.state)) continue;
    if (!districtMatchesFilter(d.district, query.district)) continue;

    if (qLower) {
      const hit =
        d.fullName.toLowerCase().includes(qLower) ||
        (d.fullNameHi ?? "").toLowerCase().includes(qLower) ||
        d.registrationNumber.toLowerCase().includes(qLower) ||
        d.specialty.toLowerCase().includes(qLower) ||
        (d.specialtyHi ?? "").toLowerCase().includes(qLower) ||
        d.city.toLowerCase().includes(qLower) ||
        d.councilCode.toLowerCase().includes(qLower);
      if (!hit) continue;
    }

    const fac = d.facilityId ? facById.get(d.facilityId) : undefined;
    matches.push({
      id: d.id,
      fullName: d.fullName,
      fullNameHi: d.fullNameHi ?? null,
      registrationNumber: d.registrationNumber,
      councilCode: d.councilCode,
      councilNameEn: d.councilNameEn,
      councilNameHi: d.councilNameHi,
      registrationYear: d.registrationYear ?? null,
      qualifications: [...d.qualifications],
      specialty: d.specialty,
      specialtyHi: d.specialtyHi ?? null,
      verificationStatus: d.verificationStatus,
      hprLinked: Boolean(d.hprIdPublic),
      city: d.city,
      district: d.district,
      state: d.state,
      affiliation: fac
        ? {
            facilityId: fac.id,
            facilitySlug: fac.slug,
            facilityName: fac.name,
            facilityNameHi: fac.nameHi,
            roleEn: d.roleEn ?? null,
            roleHi: d.roleHi ?? null,
          }
        : null,
      source: d.source,
      lastVerifiedAt: toIsoString(d.lastVerifiedAt),
    });
  }

  matches.sort((a, b) => {
    const aVerified = a.verificationStatus === "VERIFIED" ? 1 : 0;
    const bVerified = b.verificationStatus === "VERIFIED" ? 1 : 0;
    return bVerified - aVerified || a.fullName.localeCompare(b.fullName);
  });

  const total = matches.length;
  const start = (query.page - 1) * query.limit;
  return {
    items: matches.slice(start, start + query.limit),
    total,
    lastSyncedAt: latestIso(dataset.doctors.map((d) => d.lastVerifiedAt)),
  };
}

function toStrictGridCellDto(
  cell: SeedMapGridCell,
  overrides?: Partial<Pick<MapGridCellDto, "facilityCount" | "verifiedCount" | "emergencyCount" | "bloodBankCount" | "matchingBloodUnits">>,
): MapGridCellDto {
  return {
    cellId: cell.cellId,
    centerLat: cell.centerLat,
    centerLng: cell.centerLng,
    primaryState: cell.primaryState,
    primaryDistrict: cell.primaryDistrict,
    primaryDistrictHi: cell.primaryDistrictHi,
    facilityCount: Math.max(0, Math.trunc(overrides?.facilityCount ?? cell.facilityCount)),
    verifiedCount: Math.max(0, Math.trunc(overrides?.verifiedCount ?? cell.verifiedCount)),
    emergencyCount: Math.max(0, Math.trunc(overrides?.emergencyCount ?? cell.emergencyCount)),
    bloodBankCount: Math.max(0, Math.trunc(overrides?.bloodBankCount ?? cell.bloodBankCount)),
    matchingBloodUnits:
      overrides?.matchingBloodUnits !== undefined
        ? overrides.matchingBloodUnits === null
          ? null
          : Math.max(0, Math.trunc(overrides.matchingBloodUnits))
        : null,
    isIsland: Boolean(cell.isIsland),
  };
}

export function queryDemoMapGrid(query: MapGridQuery): MapGridData {
  const dataset = getNationalSeedDataset();
  const hasFacilityFilters = query.filters.length > 0;
  const bloodActive =
    query.mode === "blood" ||
    query.group !== undefined ||
    query.component !== undefined;

  // Build exact cell-level facility aggregates when chip filters are active
  const filteredFacCounts = new Map<
    string,
    { facilityCount: number; verifiedCount: number; emergencyCount: number; bloodBankCount: number }
  >();
  if (hasFacilityFilters) {
    for (const f of dataset.facilities) {
      if (query.filters.some((chip) => !facilityMatchesChip(f, chip))) continue;
      if (!stateMatchesFilter(f.state, query.state)) continue;
      if (!districtMatchesFilter(f.district, query.district)) continue;
      const latIdx = Math.floor(f.latitude / GRID_D_LAT);
      const exactCenterLat = (latIdx + 0.5) * GRID_D_LAT;
      const kmPerDegLng = Math.max(
        KM_PER_DEG_LNG_EQ * Math.cos((exactCenterLat * Math.PI) / 180),
        10.0,
      );
      const lngIdx = Math.floor(f.longitude / (CELL_SIZE_KM / kmPerDegLng));
      const cellId = `g25_${latIdx}_${lngIdx}`;
      const existing = filteredFacCounts.get(cellId) ?? {
        facilityCount: 0,
        verifiedCount: 0,
        emergencyCount: 0,
        bloodBankCount: 0,
      };
      existing.facilityCount += 1;
      if (f.isVerified) existing.verifiedCount += 1;
      if (f.hasEmergency) existing.emergencyCount += 1;
      if (f.hasBloodBank) existing.bloodBankCount += 1;
      filteredFacCounts.set(cellId, existing);
    }
  }

  // Build exact cell-level blood units when blood mode/group/component active
  const bloodUnitsByCell = new Map<string, number>();
  const bloodCentresByCell = new Map<string, Set<string>>();
  if (bloodActive) {
    const centreById = new Map(dataset.bloodCentres.map((bc) => [bc.id, bc]));
    for (const stock of dataset.bloodStocks) {
      if (query.group && stock.bloodGroup !== query.group) continue;
      if (query.component && stock.component !== query.component) continue;
      if (query.inStockOnly && stock.unitsAvailable <= 0) continue;
      const centre = centreById.get(stock.bloodCentreId);
      if (!centre) continue;
      if (!stateMatchesFilter(centre.state, query.state)) continue;
      if (!districtMatchesFilter(centre.district, query.district)) continue;

      const latIdx = Math.floor(centre.latitude / GRID_D_LAT);
      const exactCenterLat = (latIdx + 0.5) * GRID_D_LAT;
      const kmPerDegLng = Math.max(
        KM_PER_DEG_LNG_EQ * Math.cos((exactCenterLat * Math.PI) / 180),
        10.0,
      );
      const lngIdx = Math.floor(centre.longitude / (CELL_SIZE_KM / kmPerDegLng));
      const cellId = `g25_${latIdx}_${lngIdx}`;
      bloodUnitsByCell.set(
        cellId,
        (bloodUnitsByCell.get(cellId) ?? 0) + stock.unitsAvailable,
      );
      const set = bloodCentresByCell.get(cellId) ?? new Set<string>();
      set.add(centre.id);
      bloodCentresByCell.set(cellId, set);
    }
  }

  const cells: MapGridCellDto[] = [];
  for (const cell of dataset.mapGridCells) {
    if (!isWithinIndiaBounds(cell.centerLat, cell.centerLng)) continue;
    if (
      cell.centerLat < query.minLat ||
      cell.centerLat > query.maxLat ||
      cell.centerLng < query.minLng ||
      cell.centerLng > query.maxLng
    ) {
      continue;
    }
    if (!stateMatchesFilter(cell.primaryState, query.state)) continue;
    if (!districtMatchesFilter(cell.primaryDistrict, query.district)) continue;

    if (hasFacilityFilters) {
      const counts = filteredFacCounts.get(cell.cellId);
      cells.push(
        toStrictGridCellDto(cell, {
          facilityCount: counts?.facilityCount ?? 0,
          verifiedCount: counts?.verifiedCount ?? 0,
          emergencyCount: counts?.emergencyCount ?? 0,
          bloodBankCount: bloodActive
            ? (bloodCentresByCell.get(cell.cellId)?.size ?? 0)
            : (counts?.bloodBankCount ?? 0),
          matchingBloodUnits: bloodActive
            ? (bloodUnitsByCell.get(cell.cellId) ?? 0)
            : null,
        }),
      );
    } else if (bloodActive) {
      const units = bloodUnitsByCell.get(cell.cellId) ?? 0;
      const centres = bloodCentresByCell.get(cell.cellId)?.size ?? 0;
      cells.push(
        toStrictGridCellDto(cell, {
          bloodBankCount:
            query.group || query.component ? centres : cell.bloodBankCount,
          matchingBloodUnits: units,
        }),
      );
    } else {
      cells.push(toStrictGridCellDto(cell));
    }

    if (cells.length >= MAX_GRID_CELLS) break;
  }

  const maxFacilityCount = cells.reduce(
    (max, cell) => (cell.facilityCount > max ? cell.facilityCount : max),
    0,
  );

  return mapGridDataSchema.strict().parse({
    cellSizeKm: 25 as const,
    bounds: {
      minLat: query.minLat,
      maxLat: query.maxLat,
      minLng: query.minLng,
      maxLng: query.maxLng,
    },
    cells,
    maxFacilityCount,
    totalCells: cells.length,
  });
}

export function buildLocationsResponse(
  query: LocationsQuery,
  stateCounts?: ReadonlyMap<string, { facilityCount: number; bloodBankCount: number }>,
  districtCounts?: ReadonlyMap<string, { facilityCount: number; bloodBankCount: number }>,
): LocationsData {
  const qLower = query.q?.toLowerCase();
  const selectedStateMeta: IndiaStateMeta | null = query.state
    ? findStateMeta(query.state)
    : null;

  const states: StateItem[] = INDIA_STATES_AND_UTS.filter((s) => {
    if (selectedStateMeta && s.code !== selectedStateMeta.code) return false;
    if (query.state && !selectedStateMeta) {
      const raw = query.state.trim().toLowerCase();
      if (
        s.code.toLowerCase() !== raw &&
        !s.nameEn.toLowerCase().includes(raw) &&
        !s.nameHi.toLowerCase().includes(raw)
      ) {
        return false;
      }
    }
    if (qLower) {
      return (
        s.code.toLowerCase().includes(qLower) ||
        s.nameEn.toLowerCase().includes(qLower) ||
        s.nameHi.toLowerCase().includes(qLower) ||
        s.districts.some(
          (d) =>
            d.nameEn.toLowerCase().includes(qLower) ||
            d.nameHi.toLowerCase().includes(qLower),
        )
      );
    }
    return true;
  }).map((s) => {
    const counts = query.includeCounts
      ? (stateCounts?.get(s.code.toLowerCase()) ??
        stateCounts?.get(s.nameEn.toLowerCase()) ?? {
          facilityCount: 0,
          bloodBankCount: 0,
        })
      : undefined;
    const item: StateItem = {
      code: s.code,
      nameEn: s.nameEn,
      nameHi: s.nameHi,
      isUnionTerritory: s.isUnionTerritory,
      bbox: { ...s.bbox },
      center: { ...s.center },
    };
    if (counts) {
      item.facilityCount = counts.facilityCount;
      item.bloodBankCount = counts.bloodBankCount;
    }
    return item;
  });

  const districts: DistrictItem[] = [];
  const sourceStates = selectedStateMeta
    ? [selectedStateMeta]
    : INDIA_STATES_AND_UTS;

  for (const s of sourceStates) {
    if (query.state && !selectedStateMeta) {
      const raw = query.state.trim().toLowerCase();
      if (
        s.code.toLowerCase() !== raw &&
        !s.nameEn.toLowerCase().includes(raw) &&
        !s.nameHi.toLowerCase().includes(raw)
      ) {
        continue;
      }
    }
    for (const d of s.districts) {
      if (qLower) {
        const hit =
          d.nameEn.toLowerCase().includes(qLower) ||
          d.nameHi.toLowerCase().includes(qLower) ||
          s.nameEn.toLowerCase().includes(qLower) ||
          s.nameHi.toLowerCase().includes(qLower);
        if (!hit) continue;
      }
      const counts = query.includeCounts
        ? (districtCounts?.get(
            `${s.nameEn.toLowerCase()}|${d.nameEn.toLowerCase()}`,
          ) ??
          districtCounts?.get(
            `${s.code.toLowerCase()}|${d.nameEn.toLowerCase()}`,
          ) ?? { facilityCount: 0, bloodBankCount: 0 })
        : undefined;

      const item: DistrictItem = {
        code: d.code,
        stateCode: s.code,
        nameEn: d.nameEn,
        nameHi: d.nameHi,
        center: { lat: d.lat, lng: d.lng },
      };
      if (counts) {
        item.facilityCount = counts.facilityCount;
        item.bloodBankCount = counts.bloodBankCount;
      }
      districts.push(item);
    }
  }

  return { states, districts };
}

export function queryDemoLocations(query: LocationsQuery): LocationsData {
  if (!query.includeCounts) {
    return buildLocationsResponse(query);
  }
  const dataset = getNationalSeedDataset();
  const stateCounts = new Map<string, { facilityCount: number; bloodBankCount: number }>();
  const districtCounts = new Map<string, { facilityCount: number; bloodBankCount: number }>();

  for (const f of dataset.facilities) {
    const stateMeta = findStateMeta(f.state);
    const stateKey = (stateMeta?.code ?? f.state).toLowerCase();
    const sEntry = stateCounts.get(stateKey) ?? { facilityCount: 0, bloodBankCount: 0 };
    sEntry.facilityCount += 1;
    if (f.hasBloodBank) sEntry.bloodBankCount += 1;
    stateCounts.set(stateKey, sEntry);
    stateCounts.set(f.state.toLowerCase(), sEntry);

    const dKey = `${(stateMeta?.nameEn ?? f.state).toLowerCase()}|${f.district.toLowerCase()}`;
    const dEntry = districtCounts.get(dKey) ?? { facilityCount: 0, bloodBankCount: 0 };
    dEntry.facilityCount += 1;
    if (f.hasBloodBank) dEntry.bloodBankCount += 1;
    districtCounts.set(dKey, dEntry);
  }

  return buildLocationsResponse(query, stateCounts, districtCounts);
}

export function queryDemoStatsSummary(): StatsSummaryData {
  const dataset = getNationalSeedDataset();
  const statesSet = new Set<string>();
  const districtsSet = new Set<string>();

  let verifiedFacilities = 0;
  let emergency24x7Count = 0;
  let ayushmanEmpaneledCount = 0;

  for (const f of dataset.facilities) {
    statesSet.add(f.state.trim().toLowerCase());
    districtsSet.add(`${f.state.trim().toLowerCase()}|${f.district.trim().toLowerCase()}`);
    if (f.isVerified) verifiedFacilities += 1;
    if (f.hasEmergency && f.is24x7) emergency24x7Count += 1;
    if (f.ayushmanEmpaneled) ayushmanEmpaneledCount += 1;
  }

  let activeBloodUnits = 0;
  for (const s of dataset.bloodStocks) {
    if (s.unitsAvailable > 0) activeBloodUnits += s.unitsAvailable;
  }

  const verifiedDoctorsCount = dataset.doctors.filter(
    (d) => d.verificationStatus === "VERIFIED",
  ).length;

  const lastSyncedAt = latestIso([
    ...dataset.facilities.map((f) => f.ingestedAt),
    ...dataset.bloodStocks.map((s) => s.lastUpdatedAt),
    ...dataset.doctors.map((d) => d.lastVerifiedAt),
  ]);

  return {
    totalFacilities: dataset.facilities.length,
    verifiedFacilities,
    emergency24x7Count,
    bloodCentreCount: dataset.bloodCentres.length,
    activeBloodUnits,
    ayushmanEmpaneledCount,
    verifiedDoctorsCount,
    statesAndUtsCovered: statesSet.size,
    districtsCovered: districtsSet.size,
    gridCellsCount: dataset.mapGridCells.length,
    lastSyncedAt,
  };
}
