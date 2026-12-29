import { Prisma } from "@prisma/client";
import {
  BLOOD_GROUP_LABELS,
  facilitiesDataSchema,
  facilityDetailDataSchema,
  type BloodComponentEnum,
  type BloodGroupEnum,
  type DataSource,
  type FacilitiesQuery,
  type FacilityFilterChip,
  type FacilitySummary,
  type FacilityTypeValue,
  type FallbackReason,
  type PaginationMeta,
  type VerificationStatusValue,
} from "@/lib/validators";
import { redisGetJson, redisSetJson } from "@/server/cache/redis";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import {
  CACHE_TTLS,
  DatabaseUnavailableError,
  escapeLikePattern,
  getExactCellBounds,
  hashCacheKey,
  isDatabaseUnavailableError,
  queryDemoFacilities,
  queryDemoFacilityDetail,
  resolveDistrictMatchTerms,
  resolveStateMatchTerms,
  toIsoString,
  type FacilitiesData,
  type FacilityDetailData,
} from "./demoFallback";

interface FacilityRow {
  id: string;
  slug: string;
  name: string;
  name_hi: string;
  facility_type: FacilityTypeValue | null;
  address_en: string;
  address_hi: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  location_approximate: boolean;
  distance_km: number | null;
  phone: string | null;
  emergency_phone: string | null;
  is_verified: boolean;
  verified_at: Date | string | null;
  has_emergency: boolean;
  has_icu: boolean;
  has_blood_bank: boolean;
  has_delivery: boolean;
  has_pediatrics: boolean;
  has_dialysis: boolean;
  is_24x7: boolean;
  ayushman_empaneled: boolean;
  schemes: string[];
  specialties: string[];
  total_beds: number;
  icu_beds: number;
  source: string;
  ingested_at: Date | string;
}

interface FacilityDetailRow extends FacilityRow {
  hfr_id: string | null;
  tagline_en: string | null;
  tagline_hi: string | null;
  website: string | null;
  abdm_integrated: boolean;
  ventilators: number;
  rating: number | null;
  source_dataset_id: string | null;
  license: string;
}

interface FacilityBloodRow {
  blood_centre_id: string;
  blood_centre_name: string;
  blood_centre_name_hi: string;
  blood_group: BloodGroupEnum;
  component: BloodComponentEnum;
  component_subtype: string | null;
  units_available: number;
  status: "AVAILABLE" | "LOW" | "CRITICAL" | "UNAVAILABLE";
  source: string;
  last_updated_at: Date | string;
}

interface FacilityDoctorRow {
  id: string;
  full_name: string;
  full_name_hi: string | null;
  specialty: string;
  specialty_hi: string | null;
  registration_number: string;
  council_code: string;
  verification_status: VerificationStatusValue;
  role_en: string | null;
  role_hi: string | null;
}

interface NearbyFacilityRow {
  id: string;
  slug: string;
  name: string;
  name_hi: string;
  distance_km: number;
  is_verified: boolean;
  has_blood_bank: boolean;
  has_emergency: boolean;
}

interface CountRow {
  total: number;
  last_synced_at: Date | string | null;
}

export interface RepositoryResult<T> {
  data: T;
  source: DataSource;
  degraded: boolean;
  fallbackReason?: FallbackReason;
  cacheTtlSeconds?: number;
  lastSyncedAt?: string | null;
  pagination?: PaginationMeta;
}

function mapFacilityRowToSummary(row: FacilityRow): FacilitySummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    nameHi: row.name_hi,
    facilityType: row.facility_type ?? null,
    addressEn: row.address_en,
    addressHi: row.address_hi,
    city: row.city,
    district: row.district,
    state: row.state,
    pincode: row.pincode,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    locationApproximate: Boolean(row.location_approximate),
    distanceKm:
      row.distance_km === null || row.distance_km === undefined
        ? null
        : Number(row.distance_km),
    phone: row.phone ?? null,
    emergencyPhone: row.emergency_phone ?? null,
    isVerified: Boolean(row.is_verified),
    ayushmanEmpaneled: Boolean(row.ayushman_empaneled),
    capabilities: {
      hasEmergency: Boolean(row.has_emergency),
      hasIcu: Boolean(row.has_icu),
      hasBloodBank: Boolean(row.has_blood_bank),
      hasDelivery: Boolean(row.has_delivery),
      hasPediatrics: Boolean(row.has_pediatrics),
      hasDialysis: Boolean(row.has_dialysis),
      is24x7: Boolean(row.is_24x7),
    },
    schemes: Array.isArray(row.schemes) ? row.schemes : [],
    specialties: Array.isArray(row.specialties) ? row.specialties : [],
    totalBeds: Math.max(0, Number(row.total_beds)),
    icuBeds: Math.max(0, Number(row.icu_beds)),
    source: row.source,
    lastVerifiedAt: toIsoString(row.verified_at),
  };
}

function chipToCondition(chip: FacilityFilterChip): Prisma.Sql {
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

interface CachedFacilitiesPayload {
  data: FacilitiesData;
  pagination: PaginationMeta;
  lastSyncedAt: string | null;
}

export async function searchFacilities(
  query: FacilitiesQuery,
): Promise<RepositoryResult<FacilitiesData>> {
  const hasGps = query.lat !== undefined && query.lng !== undefined;
  const cacheKey = hasGps
    ? null
    : `cd:v1:fac:${hashCacheKey({
        q: query.q ?? "",
        state: query.state ?? "",
        district: query.district ?? "",
        cellId: query.cellId ?? "",
        filters: [...query.filters].sort(),
        facilityType: query.facilityType ?? "",
        ayushmanOnly: query.ayushmanOnly,
        verifiedOnly: query.verifiedOnly,
        sort: query.sort ?? "relevance",
        page: query.page,
        limit: query.limit,
      })}`;

  let redisFallbackReason: FallbackReason | undefined;
  if (cacheKey) {
    const cached = await redisGetJson<CachedFacilitiesPayload>(cacheKey);
    if (cached.hit && cached.value) {
      const parsed = facilitiesDataSchema.safeParse(cached.value.data);
      if (parsed.success) {
        return {
          data: parsed.data,
          source: "redis",
          degraded: false,
          cacheTtlSeconds: CACHE_TTLS.facilities,
          lastSyncedAt: cached.value.lastSyncedAt,
          pagination: cached.value.pagination,
        };
      }
    }
    redisFallbackReason = cached.fallbackReason;
  }

  const prisma = getPrismaClient();
  if (!prisma) {
    if (canUseDemoFallback()) {
      const demo = queryDemoFacilities(query);
      const data = facilitiesDataSchema.parse(demo.data);
      return {
        data,
        source: "demo",
        degraded: Boolean(redisFallbackReason),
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

  try {
    const conditions: Prisma.Sql[] = [Prisma.sql`1 = 1`];

    if (query.state) {
      const terms = resolveStateMatchTerms(query.state);
      conditions.push(Prisma.sql`LOWER(f.state) IN (${Prisma.join(terms)})`);
    }

    if (query.district) {
      const terms = resolveDistrictMatchTerms(query.district);
      const districtParts = terms.map((term) => {
        const pattern = `%${escapeLikePattern(term)}%`;
        return Prisma.sql`LOWER(f.district) LIKE ${pattern} ESCAPE '\\'`;
      });
      conditions.push(Prisma.sql`(${Prisma.join(districtParts, " OR ")})`);
    }

    if (query.cellId) {
      const bounds = getExactCellBounds(query.cellId);
      if (bounds) {
        conditions.push(
          Prisma.sql`f.latitude >= ${bounds.minLat} AND f.latitude < ${bounds.maxLat} AND f.longitude >= ${bounds.minLng} AND f.longitude < ${bounds.maxLng}`,
        );
      }
    }

    if (query.facilityType) {
      conditions.push(
        Prisma.sql`f.facility_type = ${query.facilityType}::"FacilityType"`,
      );
    }

    if (query.ayushmanOnly) {
      conditions.push(Prisma.sql`f.ayushman_empaneled = true`);
    }

    if (query.verifiedOnly) {
      conditions.push(Prisma.sql`f.is_verified = true`);
    }

    for (const chip of query.filters) {
      conditions.push(chipToCondition(chip));
    }

    if (hasGps && query.lat !== undefined && query.lng !== undefined) {
      const radiusMeters = (query.radiusKm ?? 25) * 1000;
      conditions.push(
        Prisma.sql`ST_DWithin(f.geom, ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography, ${radiusMeters})`,
      );
    }

    const searchText = query.q?.trim();
    if (searchText) {
      const isPincode = /^[1-9][0-9]{5}$/.test(searchText);
      const likePattern = `%${escapeLikePattern(searchText)}%`;
      const tokens = searchText
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
        .slice(0, 6);
      const tokenClauses = tokens.map((tok) => {
        const tokPattern = `%${escapeLikePattern(tok)}%`;
        return Prisma.sql`(
          f.name ILIKE ${tokPattern} ESCAPE '\\'
          OR f.name_hi ILIKE ${tokPattern} ESCAPE '\\'
          OR f.city ILIKE ${tokPattern} ESCAPE '\\'
          OR f.district ILIKE ${tokPattern} ESCAPE '\\'
          OR f.state ILIKE ${tokPattern} ESCAPE '\\'
          OR f.pincode = ${tok}
        )`;
      });
      const allTokensSql =
        tokenClauses.length > 1
          ? Prisma.sql`(${Prisma.join(tokenClauses, " AND ")})`
          : Prisma.sql`FALSE`;
      conditions.push(
        isPincode
          ? Prisma.sql`f.pincode = ${searchText}`
          : Prisma.sql`(
              f.name ILIKE ${likePattern} ESCAPE '\\'
              OR f.name_hi ILIKE ${likePattern} ESCAPE '\\'
              OR f.city ILIKE ${likePattern} ESCAPE '\\'
              OR f.district ILIKE ${likePattern} ESCAPE '\\'
              OR ${allTokensSql}
              OR f.name % ${searchText}
              OR f.name_hi % ${searchText}
            )`,
      );
    }

    const whereClause = Prisma.join(conditions, " AND ");
    const originDistance =
      hasGps && query.lat !== undefined && query.lng !== undefined
        ? Prisma.sql`ST_Distance(f.geom, ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography)`
        : null;
    // A PIN code centre can be several km off, so approximate rows never get a
    // distance figure.
    const distanceSelect = originDistance
      ? Prisma.sql`CASE WHEN f.location_approximate THEN NULL ELSE ROUND((${originDistance} / 1000.0)::numeric, 2)::double precision END AS distance_km`
      : Prisma.sql`NULL::double precision AS distance_km`;

    const effectiveSort = query.sort ?? (hasGps ? "distance" : "relevance");
    let orderClause: Prisma.Sql;
    switch (effectiveSort) {
      case "distance":
        // Precisely located hospitals first, then approximate ones by PIN area.
        orderClause = originDistance
          ? Prisma.sql`ORDER BY f.location_approximate ASC, ${originDistance} ASC, f.is_verified DESC, f.total_beds DESC`
          : Prisma.sql`ORDER BY f.is_verified DESC, f.total_beds DESC`;
        break;
      case "verified":
        orderClause = Prisma.sql`ORDER BY f.is_verified DESC, f.total_beds DESC, f.name ASC`;
        break;
      case "beds":
        orderClause = Prisma.sql`ORDER BY f.total_beds DESC, f.is_verified DESC, f.name ASC`;
        break;
      case "relevance":
      default:
        orderClause = searchText
          ? Prisma.sql`ORDER BY GREATEST(similarity(f.name, ${searchText}), similarity(f.name_hi, ${searchText})) DESC, f.is_verified DESC, f.total_beds DESC`
          : Prisma.sql`ORDER BY f.is_verified DESC, f.has_emergency DESC, f.total_beds DESC`;
        break;
    }

    const offset = (query.page - 1) * query.limit;

    const [rows, countRows] = await Promise.all([
      prisma.$queryRaw<FacilityRow[]>(Prisma.sql`
        SELECT
          f.id, f.slug, f.name, f.name_hi, f.facility_type,
          f.address_en, f.address_hi, f.city, f.district, f.state, f.pincode,
          f.latitude, f.longitude, f.location_approximate, ${distanceSelect},
          f.phone, f.emergency_phone, f.is_verified, f.verified_at,
          f.has_emergency, f.has_icu, f.has_blood_bank, f.has_delivery,
          f.has_pediatrics, f.has_dialysis, f.is_24x7,
          f.ayushman_empaneled, f.schemes, f.specialties,
          f.total_beds, f.icu_beds, f.source, f.ingested_at
        FROM facilities f
        WHERE ${whereClause}
        ${orderClause}
        LIMIT ${query.limit} OFFSET ${offset}
      `),
      prisma.$queryRaw<CountRow[]>(Prisma.sql`
        SELECT
          COUNT(*)::int AS total,
          MAX(f.ingested_at) AS last_synced_at
        FROM facilities f
        WHERE ${whereClause}
      `),
    ]);

    const total = Number(countRows[0]?.total ?? 0);
    const lastSyncedAt = toIsoString(countRows[0]?.last_synced_at ?? null);
    const pagination: PaginationMeta = {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    };

    const data = facilitiesDataSchema.parse({
      items: rows.map(mapFacilityRowToSummary),
      appliedCellId: query.cellId ?? null,
    });

    if (cacheKey) {
      await redisSetJson<CachedFacilitiesPayload>(
        cacheKey,
        { data, pagination, lastSyncedAt },
        CACHE_TTLS.facilities,
      );
    }

    return {
      data,
      source: "postgres",
      degraded: Boolean(redisFallbackReason),
      fallbackReason: redisFallbackReason,
      cacheTtlSeconds: cacheKey ? CACHE_TTLS.facilities : undefined,
      lastSyncedAt,
      pagination,
    };
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      if (canUseDemoFallback()) {
        const demo = queryDemoFacilities(query);
        return {
          data: facilitiesDataSchema.parse(demo.data),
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

export async function findFacilityDetail(
  idOrSlug: string,
): Promise<RepositoryResult<FacilityDetailData | null>> {
  const normalizedKey = idOrSlug.trim().toLowerCase();
  const cacheKey = `cd:v1:fac:detail:${normalizedKey}`;

  const cached = await redisGetJson<FacilityDetailData>(cacheKey);
  if (cached.hit && cached.value) {
    const parsed = facilityDetailDataSchema.safeParse(cached.value);
    if (parsed.success) {
      return {
        data: parsed.data,
        source: "redis",
        degraded: false,
        cacheTtlSeconds: CACHE_TTLS.facilityDetail,
      };
    }
  }
  const redisFallbackReason = cached.fallbackReason;

  const prisma = getPrismaClient();
  if (!prisma) {
    if (canUseDemoFallback()) {
      const demo = queryDemoFacilityDetail(idOrSlug);
      return {
        data: demo.data ? facilityDetailDataSchema.parse(demo.data) : null,
        source: "demo",
        degraded: Boolean(redisFallbackReason),
        fallbackReason: redisFallbackReason,
        lastSyncedAt: demo.lastSyncedAt,
      };
    }
    throw new DatabaseUnavailableError();
  }

  try {
    const rows = await prisma.$queryRaw<FacilityDetailRow[]>(Prisma.sql`
      SELECT
        f.id, f.slug, f.hfr_id, f.name, f.name_hi, f.tagline_en, f.tagline_hi,
        f.facility_type, f.address_en, f.address_hi, f.city, f.district, f.state,
        f.pincode, f.latitude, f.longitude, f.location_approximate,
        NULL::double precision AS distance_km,
        f.phone, f.emergency_phone, f.website, f.is_verified, f.verified_at,
        f.has_emergency, f.has_icu, f.has_blood_bank, f.has_delivery,
        f.has_pediatrics, f.has_dialysis, f.is_24x7,
        f.ayushman_empaneled, f.abdm_integrated, f.schemes, f.specialties,
        f.total_beds, f.icu_beds, f.ventilators, f.rating,
        f.source, f.source_dataset_id, f.license, f.ingested_at
      FROM facilities f
      WHERE f.id = ${idOrSlug} OR LOWER(f.slug) = ${normalizedKey}
      LIMIT 1
    `);

    const row = rows[0];
    if (!row) {
      return {
        data: null,
        source: "postgres",
        degraded: Boolean(redisFallbackReason),
        fallbackReason: redisFallbackReason,
      };
    }

    const [bloodRows, doctorRows, nearbyRows] = await Promise.all([
      prisma.$queryRaw<FacilityBloodRow[]>(Prisma.sql`
        SELECT
          bc.id AS blood_centre_id,
          bc.name AS blood_centre_name,
          bc.name_hi AS blood_centre_name_hi,
          bs.blood_group,
          bs.component,
          bs.component_subtype,
          bs.units_available,
          bs.status,
          bs.source,
          bs.last_updated_at
        FROM blood_centres bc
        INNER JOIN blood_stock bs ON bs.blood_centre_id = bc.id
        WHERE bc.facility_id = ${row.id}
        ORDER BY bs.units_available DESC, bs.last_updated_at DESC
        LIMIT 64
      `),
      prisma.$queryRaw<FacilityDoctorRow[]>(Prisma.sql`
        SELECT
          d.id, d.full_name, d.full_name_hi, d.specialty, d.specialty_hi,
          d.registration_number, d.council_code, d.verification_status,
          d.role_en, d.role_hi
        FROM doctors d
        WHERE d.facility_id = ${row.id}
        ORDER BY (d.verification_status = 'VERIFIED') DESC, d.full_name ASC
        LIMIT 25
      `),
      prisma.$queryRaw<NearbyFacilityRow[]>(Prisma.sql`
        SELECT
          other.id, other.slug, other.name, other.name_hi,
          ROUND((ST_Distance(
            other.geom,
            ST_SetSRID(ST_MakePoint(${row.longitude}, ${row.latitude}), 4326)::geography
          ) / 1000.0)::numeric, 2)::double precision AS distance_km,
          other.is_verified,
          other.has_blood_bank,
          other.has_emergency
        FROM facilities other
        WHERE other.id <> ${row.id}
          -- "Nearby" needs a precise position on both sides.
          AND other.location_approximate = false
          AND ${row.location_approximate} = false
          AND ST_DWithin(
            other.geom,
            ST_SetSRID(ST_MakePoint(${row.longitude}, ${row.latitude}), 4326)::geography,
            250000
          )
        ORDER BY distance_km ASC, other.has_emergency DESC, other.is_verified DESC
        LIMIT 6
      `),
    ]);

    const summary = mapFacilityRowToSummary(row);
    const detail = facilityDetailDataSchema.parse({
      facility: {
        ...summary,
        hfrId: row.hfr_id ?? null,
        taglineEn: row.tagline_en ?? null,
        taglineHi: row.tagline_hi ?? null,
        website: row.website ?? null,
        abdmIntegrated: Boolean(row.abdm_integrated),
        ventilators: Math.max(0, Number(row.ventilators)),
        rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
        provenance: {
          source: row.source,
          sourceDatasetId: row.source_dataset_id ?? null,
          license: row.license,
          ingestedAt: toIsoString(row.ingested_at) ?? new Date().toISOString(),
        },
      },
      bloodInventory: bloodRows.map((b) => ({
        bloodCentreId: b.blood_centre_id,
        bloodCentreName: b.blood_centre_name,
        bloodCentreNameHi: b.blood_centre_name_hi,
        bloodGroup: b.blood_group,
        label: BLOOD_GROUP_LABELS[b.blood_group],
        component: b.component,
        componentSubtype: b.component_subtype ?? null,
        unitsAvailable: Math.max(0, Number(b.units_available)),
        status: b.status,
        source: b.source,
        lastUpdatedAt: toIsoString(b.last_updated_at) ?? new Date().toISOString(),
      })),
      doctors: doctorRows.map((d) => ({
        id: d.id,
        fullName: d.full_name,
        fullNameHi: d.full_name_hi ?? null,
        specialty: d.specialty,
        specialtyHi: d.specialty_hi ?? null,
        registrationNumber: d.registration_number,
        councilCode: d.council_code,
        verificationStatus: d.verification_status,
        roleEn: d.role_en ?? null,
        roleHi: d.role_hi ?? null,
      })),
      nearbyFacilities: nearbyRows.map((n) => ({
        id: n.id,
        slug: n.slug,
        name: n.name,
        nameHi: n.name_hi,
        distanceKm: Math.max(0, Number(n.distance_km)),
        isVerified: Boolean(n.is_verified),
        hasBloodBank: Boolean(n.has_blood_bank),
        hasEmergency: Boolean(n.has_emergency),
      })),
    });

    await redisSetJson(cacheKey, detail, CACHE_TTLS.facilityDetail);

    return {
      data: detail,
      source: "postgres",
      degraded: Boolean(redisFallbackReason),
      fallbackReason: redisFallbackReason,
      cacheTtlSeconds: CACHE_TTLS.facilityDetail,
      lastSyncedAt: detail.facility.provenance.ingestedAt,
    };
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      if (canUseDemoFallback()) {
        const demo = queryDemoFacilityDetail(idOrSlug);
        return {
          data: demo.data ? facilityDetailDataSchema.parse(demo.data) : null,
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
