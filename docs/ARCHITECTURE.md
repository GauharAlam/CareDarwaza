# CareDarwaza — System Architecture & API Specification

This document defines the runtime architecture, PostgreSQL + PostGIS schema strategy, Upstash Redis caching and fallback model, ETL pipeline, security posture, and exact REST API contracts for **CareDarwaza**.

---

## 1. Module & Layer Boundaries

```text
src/
├── app/
│   ├── layout.tsx                   # Fonts (Fraunces, Plus Jakarta Sans, Noto Sans Devanagari), SSR lang
│   ├── globals.css                  # Tailwind v4 @theme tokens ("Indigo Meridian & Warm Coral")
│   ├── page.tsx                     # Unified 3-mode discovery workspace (nearby | blood | doctor)
│   ├── facilities/[id]/page.tsx     # Facility detail page (capabilities, blood, doctors, nearby)
│   ├── emergency/page.tsx           # Urgent 24×7 triage & national helplines (108/112/104)
│   └── api/
│       ├── facilities/route.ts      # GET /api/facilities
│       ├── facilities/[id]/route.ts # GET /api/facilities/[id]
│       ├── blood/route.ts           # GET /api/blood
│       ├── doctors/route.ts         # GET /api/doctors
│       ├── map/grid/route.ts        # GET /api/map/grid
│       ├── locations/route.ts       # GET /api/locations
│       ├── stats/summary/route.ts   # GET /api/stats/summary
│       └── health/route.ts          # GET /api/health (ops probe)
├── components/
│   ├── map/IndiaDotMatrixMap.tsx    # HiDPI <canvas> 25 km grid map (DPR-scaled, O(1) hit-testing)
│   ├── discovery/                   # Mode tabs, hero search, filters, state/district picker, cards
│   ├── blood/                       # Blood group matrix, component selector, freshness badge
│   ├── doctor/                      # Doctor search, NMC/SMC council picker, verification badges
│   └── ui/                          # shadcn/ui primitives (Radix + Tailwind v4)
├── lib/
│   ├── env.ts                       # Zod-validated server env parsing
│   ├── i18n/                        # Typed EN + HI dictionaries & Devanagari helpers
│   ├── schemas/                     # Shared Zod input & output schemas + India bbox constants
│   ├── geo/grid.ts                  # Shared ~25 km grid math (mirrors SQL/ETL formula)
│   └── api-response.ts              # Unified { data, meta, error } builder & error codes
└── server/
    ├── db/prisma.ts                 # Prisma singleton (server-only)
    ├── cache/redis.ts               # Upstash Redis client + timeout wrapper + circuit breaker
    ├── rate-limit.ts                # Upstash sliding-window limiter + graceful fail-open fallback
    ├── providers/
    │   ├── blood/                   # BloodStockProvider interface + eRaktKosh / Postgres / Demo
    │   └── doctors/                 # DoctorVerificationProvider interface + NMC / ABDM HPR / Postgres / Demo
    ├── repositories/                # Parameterized Prisma $queryRaw PostGIS queries
    └── services/                    # Cache-aside orchestration, degradation flags, DTO mapping
scripts/
└── etl/
    ├── ingest-facilities.ts         # Streaming data.gov.in / AIKosh CSV -> PostGIS pipeline
    ├── rebuild-map-grid.ts          # Transactional 25 km map_grid_cells builder + Redis invalidation
    └── cleaners.ts                  # India bbox, PIN, phone, Devanagari, dedupe pure functions
```

---

## 2. Mermaid Diagrams

### 2.1 Request, Caching & Graceful Fallback Flow

```mermaid
flowchart TD
    U["Client (Browser / 375px Mobile / HiDPI Canvas)"] -->|"HTTPS GET + URL Params"| MW["Next.js 15 Route Handler"]
    MW --> RL["Rate Limiter (Upstash sliding window, fail-open on timeout)"]
    RL -->|"429 RATE_LIMITED"| ERR429["Envelope: { data: null, meta, error }"]
    RL --> ZIN["Zod Query Validator"]
    ZIN -->|"400 VALIDATION_ERROR"| ERR400["Envelope: { data: null, meta, error }"]
    ZIN --> SVC["Domain Service Layer"]

    SVC --> RGET{"Upstash Redis GET\n(timeout <= 800 ms)"}
    RGET -->|"Cache HIT"| ZOUT["Zod Output Validator (.strict on /map/grid)"]
    RGET -->|"MISS / Timeout / Error"| PROV{"Live External Adapter configured?\n(blood: e-RaktKosh, doctor: NMC/HPR)"}

    PROV -->|"Yes + Circuit Closed"| EXT["External Govt API\n(AbortSignal <= 1500 ms)"]
    EXT -->|"200 Validated"| RSET["Redis SETEX (async best-effort)"]
    EXT -->|"Timeout / 5xx / Bad Schema"| PG["Supabase PostgreSQL + PostGIS\n($queryRaw parameterized)"]

    PROV -->|"No / Circuit Open"| PG
    PG -->|"Success (degraded=true if fallback)"| RSET
    PG -->|"DB Unreachable"| DEMO{"ALLOW_DEMO_DATASET=true?\n(dev/test ONLY)"}
    DEMO -->|"Yes"| DEMODATA["Seeded Demo Repo\n(meta.source = 'demo')"]
    DEMO -->|"No (production)"| ERR503["503 DATABASE_UNAVAILABLE"]

    RSET --> ZOUT
    DEMODATA --> ZOUT
    ZOUT --> RESP["200 JSON { data, meta, error: null }"]
```

### 2.2 ETL Pipeline & 25 km Grid Materialization Flow

```mermaid
flowchart LR
    SRC1["data.gov.in Hospital CSVs\n(GODL-India)"] --> STREAM["Streaming CSV Reader\n(chunked, bounded RAM)"]
    SRC2["AIKosh Health Datasets\n(GODL-India)"] --> STREAM
    SRC3["LGD State / District CSV\n(GODL-India)"] --> LOCLOAD["Location Normalizer\n(centroids & bboxes)"]

    STREAM --> CLEAN["Cleaner & Hygiene Gate"]
    CLEAN -->|"Invalid coords, out of India bbox\nlat 6.5..37.5, lng 68.0..97.5,\nbad PIN, missing name"| REJ["Quarantine Rejects CSV\n(reason code + row hash)"]
    CLEAN -->|"Valid + normalized + HI label"| DEDUPE["Deduplicator\n(HFR ID -> PIN + name + <250 m)"]

    DEDUPE --> UPSERT["Batch Upsert Transaction\n(Prisma / parameterized SQL)"]
    LOCLOAD --> UPSERT

    UPSERT --> DB[("Supabase PostgreSQL + PostGIS\nfacilities, blood_inventory,\ndoctors, locations")]
    DB -->|"Trigger sets geography(Point, 4326)\n+ GiST index"| GRID["25 km Grid Binning Job\n(rebuild-map-grid.ts)"]
    GRID --> MGC[("map_grid_cells\n~4.5k-5.5k pre-binned cells\nincl. Lakshadweep & A&N")]
    MGC --> INV["Invalidate / Warm Upstash Redis\n(cd:v1:grid:*, cd:v1:stats:*, cd:v1:loc:*)"]
```

### 2.3 Core Relational & Geospatial Schema (Target State)

```mermaid
erDiagram
    LOCATIONS_STATE ||--o{ LOCATIONS_DISTRICT : contains
    FACILITIES ||--o{ BLOOD_INVENTORY : stocks
    FACILITIES ||--o{ DOCTOR_FACILITIES : hosts
    DOCTORS ||--o{ DOCTOR_FACILITIES : practices_at
    FACILITIES ||--o{ FACILITY_REPORTS : receives

    LOCATIONS_STATE {
        string code PK
        string name_en
        string name_hi
        float bbox_min_lat
        float bbox_min_lng
        float bbox_max_lat
        float bbox_max_lng
    }
    LOCATIONS_DISTRICT {
        string code PK
        string state_code FK
        string name_en
        string name_hi
        float center_lat
        float center_lng
        int facility_count
    }
    FACILITIES {
        string id PK
        string slug UK
        string hfr_id UK
        string name_en
        string name_hi
        enum facility_type
        string city
        string district_code FK
        string state_code FK
        string pincode
        float latitude
        float longitude
        geography location "Point, 4326 (GiST)"
        boolean is_verified
        boolean is_24x7_emergency
        boolean has_blood_bank
        boolean has_delivery_ward
        boolean has_pediatric_icu
        boolean has_dialysis
        int total_beds
        int icu_beds
        boolean ayushman_empaneled
        string source
        string license
        datetime ingested_at
    }
    BLOOD_INVENTORY {
        string id PK
        string facility_id FK
        enum blood_group "A_POS..O_NEG"
        enum component "WHOLE_BLOOD|PRBC|PLATELETS|PLASMA"
        string component_subtype "nullable: FFP|RDP|SDP"
        int units_available
        enum status "AVAILABLE|LOW|CRITICAL|UNAVAILABLE"
        string source
        datetime last_updated_at
    }
    DOCTORS {
        string id PK
        string registration_number
        string council_code
        string hpr_id_public "optional masked/public"
        string name_en
        string name_hi
        string specialty
        string[] qualifications
        int registration_year
        enum verification_status "VERIFIED|PENDING|SUSPENDED|REVOKED|UNVERIFIED"
        string city
        string state_code
        string district_code
        string source
        datetime last_verified_at
    }
    DOCTOR_FACILITIES {
        string doctor_id PK,FK
        string facility_id PK,FK
        string role_en
        string role_hi
        boolean is_primary
    }
    FACILITY_REPORTS {
        string id PK
        string facility_id FK
        enum report_type
        enum blood_group
        string note
        datetime created_at
    }
    MAP_GRID_CELLS {
        string cell_id PK "g25_<latIdx>_<lngIdx>"
        int lat_idx
        int lng_idx
        float center_lat
        float center_lng
        string primary_state_code
        string primary_district_code
        int facility_count
        int verified_count
        int emergency_count
        int blood_bank_count
        int icu_count
        int delivery_count
        int sick_child_count
        int dialysis_count
    }
```

---

## 3. Geospatial Indexing & ~25 km Grid Formula

### 3.1 India Bounding Box Constant
Shared across Zod schemas, ETL cleaners, and PostGIS queries:
- `INDIA_BOUNDS = { minLat: 6.5, maxLat: 37.5, minLng: 68.0, maxLng: 97.5 }`
- Covers mainland India, **Lakshadweep** (`8.2°N–12.3°N, 71.6°E–74.0°E`), and **Andaman & Nicobar Islands** (`6.75°N–13.7°N, 92.2°E–94.0°E`).

### 3.2 Deterministic Metric ~25 km Cell Binning
Used identically in PostgreSQL/PostGIS (`rebuild-map-grid.ts`), dynamic filtered `$queryRaw` grid aggregations, and TypeScript (`src/lib/geo/grid.ts`):

```ts
const CELL_KM = 25.0;
const KM_PER_DEG_LAT = 110.574;
const D_LAT = CELL_KM / KM_PER_DEG_LAT; // ~0.22609 deg

export function coordToCell(lat: number, lng: number) {
  const latIdx = Math.floor(lat / D_LAT);
  const centerLat = (latIdx + 0.5) * D_LAT;
  const kmPerDegLng = Math.max(111.320 * Math.cos((centerLat * Math.PI) / 180), 10.0);
  const dLng = CELL_KM / kmPerDegLng;
  const lngIdx = Math.floor(lng / dLng);
  const centerLng = (lngIdx + 0.5) * dLng;
  return {
    cellId: `g25_${latIdx}_${lngIdx}`,
    latIdx,
    lngIdx,
    centerLat: Number(centerLat.toFixed(4)),
    centerLng: Number(centerLng.toFixed(4)),
    halfLatDeg: D_LAT / 2,
    halfLngDeg: dLng / 2,
  };
}
```
Why integer indices (`g25_${latIdx}_${lngIdx}`)?
- Eliminates floating-point rounding drift between SQL `ROUND()` and JS.
- Guarantees exact O(1) primary-key lookup (`cell_id = $1`) when a user clicks a dot on the map.
- Keeps cell dimensions genuinely ~25 km × 25 km from Indira Point (6.75°N) up to Ladakh (37.1°N).

### 3.3 PostGIS Query Patterns (Strictly Parameterized)
- **Nearby facilities (`ST_DWithin` on GiST-indexed `geography(Point, 4326)`):**
  ```ts
  // All values bound as parameters via Prisma tagged templates — never string interpolation
  const rows = await prisma.$queryRaw<FacilityRow[]>(Prisma.sql`
    SELECT
      f.id, f.slug, f.name_en, f.name_hi, f.facility_type,
      f.city, f.district_code, f.state_code, f.pincode,
      f.latitude, f.longitude,
      f.is_verified, f.is_24x7_emergency, f.has_blood_bank,
      f.has_delivery_ward, f.has_pediatric_icu, f.has_dialysis,
      f.total_beds, f.icu_beds, f.ayushman_empaneled,
      ROUND((ST_Distance(
        f.location,
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
      ) / 1000.0)::numeric, 2)::double precision AS distance_km
    FROM facilities f
    WHERE ST_DWithin(
      f.location,
      ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
      ${radiusKm * 1000}
    )
    ${filterConditions}
    ORDER BY distance_km ASC, f.is_verified DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
  ```
- **Cell click filter:** Resolve `cellId` → `centerLat, centerLng, halfLatDeg, halfLngDeg` deterministically (rejecting malformed IDs with `400 VALIDATION_ERROR`), then query with a bounding predicate on `latitude` / `longitude` (or exact `lat_idx`/`lng_idx` expression matching `map_grid_cells`) so every facility inside that exact clicked cell returns!
- **Filtered map grid:** When no filters are active, query the precomputed `map_grid_cells` table directly (index scan on `(center_lat, center_lng)`). When capability/blood filters are active, run a parameterized CTE aggregate on `facilities` (optionally joined to `blood_inventory`) returning **only** aggregated cell rows — cached in Redis by canonical sorted filter hash!

---

## 4. Caching, Timeout & Circuit-Breaker Strategy

| Endpoint | Redis Key Pattern (`cd:v1:*`) | TTL | Redis Timeout | External Timeout | Fallback |
|---|---|---|---|---|---|
| `GET /api/stats/summary` | `cd:v1:stats:summary` | 300 s | 800 ms | — | PostgreSQL aggregate |
| `GET /api/locations` | `cd:v1:loc:<state\|all>:<counts>` | 3600 s | 800 ms | — | PostgreSQL `locations_*` |
| `GET /api/map/grid` | `cd:v1:grid:<bboxQ>:<filterHash>` | 120 s (unfiltered: 600 s) | 800 ms | — | PostgreSQL `map_grid_cells` / CTE |
| `GET /api/facilities` | `cd:v1:fac:<queryHash>` (skip when exact GPS) | 60 s | 600 ms | — | PostgreSQL + PostGIS |
| `GET /api/facilities/[id]` | `cd:v1:fac:detail:<id>` | 120 s | 600 ms | — | PostgreSQL + PostGIS |
| `GET /api/blood` | `cd:v1:blood:<queryHash>` | 60 s | 600 ms | 1500 ms (e-RaktKosh) | PostgreSQL `blood_inventory` |
| `GET /api/doctors` | `cd:v1:doc:<queryHash>` | 300 s | 600 ms | 1500 ms (NMC/HPR) | PostgreSQL `doctors` |

**Circuit Breaker:** If an external provider fails/times out **3 times within 60 s**, skip calling it for **60 s** (serving PostgreSQL immediately with `meta.degraded: true`, `meta.fallbackReason: "PROVIDER_CIRCUIT_OPEN"`). Reset on next probe success.

**Bbox Quantization for Grid Cache Hit Rate:** Round incoming `minLat`/`minLng`/`maxLat`/`maxLng` outward to the nearest `0.5°` (clipped to `INDIA_BOUNDS`) when forming the Redis cache key so slight pans hit cache consistently.

---

## 5. Unified API Response Envelope & Error Contract

Every endpoint returns the same JSON envelope (Content-Type `application/json; charset=utf-8`):

```ts
export interface ApiMeta {
  requestId: string;
  timestamp: string;           // ISO-8601 UTC
  source: "redis" | "postgres" | "eraktkosh" | "nmc" | "abdm_hpr" | "demo";
  degraded: boolean;
  fallbackReason?:
    | "REDIS_TIMEOUT"
    | "REDIS_ERROR"
    | "PROVIDER_TIMEOUT"
    | "PROVIDER_ERROR"
    | "PROVIDER_CIRCUIT_OPEN"
    | "PROVIDER_UNCONFIGURED";
  cacheTtlSeconds?: number;
  lastSyncedAt?: string | null;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiError {
  code:
    | "VALIDATION_ERROR"
    | "NOT_FOUND"
    | "RATE_LIMITED"
    | "DATABASE_UNAVAILABLE"
    | "INTERNAL_ERROR";
  message: string;
  messageHi: string;
  details?: Record<string, string[]>; // Zod fieldErrors only — never stack traces
}

export interface ApiResponse<T> {
  data: T | null;
  meta: ApiMeta;
  error: ApiError | null;
}
```

| HTTP Status | When Used |
|---|---|
| `200` | Valid query (including empty `[]` results and graceful degraded fallbacks) |
| `400` | Zod query/path/body validation failure (`VALIDATION_ERROR`) |
| `404` | Unknown facility ID/slug on `/api/facilities/[id]` (`NOT_FOUND`) |
| `429` | Rate limit exceeded (`RATE_LIMITED`, includes `Retry-After` header) |
| `503` | PostgreSQL unreachable in production (`ALLOW_DEMO_DATASET=false`) (`DATABASE_UNAVAILABLE`) |
| `500` | Unexpected server fault (sanitized generic message, logged with `requestId`) |

---

## 6. Exact REST API Contracts

### 6.1 `GET /api/facilities`

Search and filter hospitals, CHCs, AIIMS/tertiary institutes, trusts, and standalone blood centres.

**Query Parameters (Zod):**
| Param | Type & Constraint | Default | Notes |
|---|---|---|---|
| `q` | `string`, max 100 | — | Name (EN/HI), 6-digit PIN, city, or district |
| `lat`, `lng` | `number`, India bbox (`6.5..37.5`, `68.0..97.5`) | — | Both required together; enables `ST_DWithin` + `distanceKm` |
| `radiusKm` | `number`, `1..250` | `25` | Used with `lat`/`lng` |
| `state` | `string`, 2–40 chars (state code or slug) | — | Filter by state |
| `district` | `string`, 2–60 chars (district code or slug) | — | Filter by district |
| `cellId` | `string`, regex `/^g25_-?\d{1,3}_-?\d{1,3}$/` | — | Filter to exact 25 km map cell |
| `filters` | CSV of `emergency \| icu \| blood \| delivery \| sick_child \| dialysis` | — | AND semantics across selected chips |
| `facilityType` | `GOVERNMENT \| PRIVATE \| TRUST \| COMMUNITY_HEALTH_CENTER \| AIIMS_TERTIARY \| BLOOD_BANK_STANDALONE` | — | Optional type filter |
| `ayushmanOnly` | boolean coercion (`"true" \| "1"`) | `false` | PM-JAY empaneled only |
| `verifiedOnly` | boolean coercion | `false` | Verified registry records only |
| `sort` | `relevance \| distance \| verified \| beds` | `distance` if `lat/lng`, else `relevance` | Server-validated allowlist |
| `page` | `int`, `1..500` | `1` | Pagination |
| `limit` | `int`, `1..50` | `20` | Hard cap 50 |
| `lang` | `en \| hi` | `en` | Affects localized fallback error text |

**Response `data`:**
```json
{
  "data": {
    "items": [
      {
        "id": "fac_aiims_del",
        "slug": "aiims-new-delhi",
        "nameEn": "All India Institute of Medical Sciences, New Delhi",
        "nameHi": "अखिल भारतीय आयुर्विज्ञान संस्थान, नई दिल्ली",
        "facilityType": "AIIMS_TERTIARY",
        "addressEn": "Sri Aurobindo Marg, Ansari Nagar, New Delhi",
        "addressHi": "श्री अरबिंदो मार्ग, अंसारी नगर, नई दिल्ली",
        "city": "New Delhi",
        "districtCode": "DL-NEW-DELHI",
        "districtNameEn": "New Delhi",
        "districtNameHi": "नई दिल्ली",
        "stateCode": "DL",
        "stateNameEn": "Delhi",
        "stateNameHi": "दिल्ली",
        "pincode": "110029",
        "latitude": 28.5672,
        "longitude": 77.21,
        "distanceKm": 3.42,
        "phone": "+91-11-26588500",
        "emergencyPhone": "+91-11-26588700",
        "isVerified": true,
        "ayushmanEmpaneled": true,
        "capabilities": {
          "emergency": true,
          "icu": true,
          "blood": true,
          "delivery": true,
          "sickChild": true,
          "dialysis": true
        },
        "totalBeds": 2478,
        "icuBeds": 240,
        "source": "data.gov.in",
        "lastVerifiedAt": "2026-12-28T10:30:00.000Z"
      }
    ],
    "appliedCell": null
  },
  "meta": {
    "requestId": "req_01j...",
    "timestamp": "2026-12-29T06:48:00.000Z",
    "source": "postgres",
    "degraded": false,
    "pagination": { "page": 1, "limit": 20, "total": 142, "totalPages": 8 }
  },
  "error": null
}
```

---

### 6.2 `GET /api/facilities/[id]`

Fetch full details for one facility (accepts internal `id` or URL `slug`), including blood inventory snapshot, linked doctors, and up to 6 nearby facilities via PostGIS `ST_DWithin`.

**Path Param:** `id` (`string`, regex `/^[a-zA-Z0-9_-]{3,80}$/`).
**Query Param:** `lang` (`en | hi`, optional).

**Response `data`:**
```json
{
  "data": {
    "facility": {
      "id": "fac_aiims_del",
      "slug": "aiims-new-delhi",
      "hfrId": "IN0710000123",
      "nameEn": "All India Institute of Medical Sciences, New Delhi",
      "nameHi": "अखिल भारतीय आयुर्विज्ञान संस्थान, नई दिल्ली",
      "taglineEn": "National tertiary referral and trauma centre",
      "taglineHi": "राष्ट्रीय तृतीयक रेफरल एवं ट्रॉमा केंद्र",
      "facilityType": "AIIMS_TERTIARY",
      "addressEn": "Sri Aurobindo Marg, Ansari Nagar, New Delhi",
      "addressHi": "श्री अरबिंदो मार्ग, अंसारी नगर, नई दिल्ली",
      "city": "New Delhi",
      "districtCode": "DL-NEW-DELHI",
      "stateCode": "DL",
      "pincode": "110029",
      "latitude": 28.5672,
      "longitude": 77.21,
      "phone": "+91-11-26588500",
      "emergencyPhone": "+91-11-26588700",
      "website": "https://www.aiims.edu",
      "isVerified": true,
      "ayushmanEmpaneled": true,
      "abdmIntegrated": true,
      "capabilities": {
        "emergency": true,
        "icu": true,
        "blood": true,
        "delivery": true,
        "sickChild": true,
        "dialysis": true
      },
      "totalBeds": 2478,
      "icuBeds": 240,
      "ventilators": 115,
      "specialties": ["Cardiology", "Trauma", "Paediatrics", "Obstetrics", "Nephrology"],
      "provenance": {
        "source": "data.gov.in",
        "license": "GODL-India",
        "ingestedAt": "2026-12-28T04:00:00.000Z"
      },
      "lastVerifiedAt": "2026-12-28T10:30:00.000Z"
    },
    "bloodInventory": [
      {
        "bloodGroup": "O_POS",
        "label": "O+",
        "component": "PRBC",
        "componentSubtype": null,
        "unitsAvailable": 18,
        "status": "AVAILABLE",
        "source": "eraktkosh",
        "lastUpdatedAt": "2026-12-29T06:20:00.000Z"
      }
    ],
    "doctors": [
      {
        "id": "doc_101",
        "nameEn": "Dr. Ananya Sharma",
        "nameHi": "डॉ. अनन्या शर्मा",
        "specialty": "Cardiology",
        "registrationNumber": "DMC-48219",
        "councilCode": "DMC",
        "verificationStatus": "VERIFIED",
        "roleEn": "Senior Consultant",
        "roleHi": "वरिष्ठ परामर्शदाता"
      }
    ],
    "nearbyFacilities": [
      {
        "id": "fac_safdarjung",
        "slug": "safdarjung-hospital-new-delhi",
        "nameEn": "Safdarjung Hospital",
        "nameHi": "सफदरजंग अस्पताल",
        "distanceKm": 0.65,
        "isVerified": true,
        "hasBloodBank": true,
        "is24x7Emergency": true
      }
    ],
    "recentReportsCount": 2
  },
  "meta": {
    "requestId": "req_01j...",
    "timestamp": "2026-12-29T06:48:00.000Z",
    "source": "redis",
    "degraded": false,
    "cacheTtlSeconds": 120
  },
  "error": null
}
```
Returns `404 NOT_FOUND` if no facility matches `id` or `slug`.

---

### 6.3 `GET /api/blood`

Query live blood stock across blood centres and hospital blood banks, backed by Redis → `BloodStockProvider` (`e-RaktKosh`) → PostgreSQL fallback.

**Query Parameters (Zod):**
| Param | Type & Constraint | Default | Notes |
|---|---|---|---|
| `group` | `A+ \| A- \| B+ \| B- \| AB+ \| AB- \| O+ \| O-` or enum `A_POS..O_NEG` | — | Normalized to canonical enum internally |
| `component` | `WHOLE_BLOOD \| PRBC \| PLATELETS \| PLASMA` | — | `FFP` alias mapped to `PLASMA` |
| `inStockOnly` | boolean coercion | `true` | Filters `unitsAvailable > 0` |
| `q` | `string`, max 100 | — | Facility name, city, or PIN |
| `state`, `district`, `cellId` | Same constraints as `/api/facilities` | — | Location / map-cell filter |
| `lat`, `lng`, `radiusKm` | India bbox + `1..250` | `radiusKm=50` | Distance sorting & radius filter |
| `sort` | `units \| distance \| freshness` | `distance` if `lat/lng`, else `units` | Allowlisted |
| `page`, `limit`, `lang` | `page: 1..500`, `limit: 1..50`, `lang: en\|hi` | `1`, `20`, `en` | Pagination |

**Response `data`:**
```json
{
  "data": {
    "items": [
      {
        "inventoryId": "inv_001",
        "facilityId": "fac_irch_del",
        "facilitySlug": "red-cross-national-hq-new-delhi",
        "facilityNameEn": "Indian Red Cross Society Blood Bank",
        "facilityNameHi": "भारतीय रेड क्रॉस सोसाइटी रक्त केंद्र",
        "city": "New Delhi",
        "districtNameEn": "Central Delhi",
        "districtNameHi": "मध्य दिल्ली",
        "stateCode": "DL",
        "pincode": "110001",
        "phone": "+91-11-23711551",
        "latitude": 28.6219,
        "longitude": 77.209,
        "distanceKm": 4.1,
        "isVerified": true,
        "bloodGroup": "O_NEG",
        "bloodGroupLabel": "O-",
        "component": "PLATELETS",
        "componentSubtype": "RDP",
        "unitsAvailable": 4,
        "status": "LOW",
        "isStale": false,
        "source": "eraktkosh",
        "lastUpdatedAt": "2026-12-29T06:34:00.000Z"
      }
    ],
    "summary": {
      "totalCentres": 19,
      "totalUnits": 146,
      "newestUpdateAt": "2026-12-29T06:34:00.000Z",
      "staleCount": 2
    }
  },
  "meta": {
    "requestId": "req_01j...",
    "timestamp": "2026-12-29T06:48:00.000Z",
    "source": "postgres",
    "degraded": true,
    "fallbackReason": "PROVIDER_TIMEOUT",
    "lastSyncedAt": "2026-12-29T06:34:00.000Z",
    "pagination": { "page": 1, "limit": 20, "total": 19, "totalPages": 1 }
  },
  "error": null
}
```
*(Freshness rule: `isStale = true` when `now - lastUpdatedAt > 6 hours`; UI escalates to a strong phone-confirmation banner past 24 hours.)*

---

### 6.4 `GET /api/doctors`

Search doctors and verify NMC / State Medical Council registration records via Redis → `DoctorVerificationProvider` (`NMC` / `ABDM HPR`) → PostgreSQL fallback.

**Query Parameters (Zod):**
| Param | Type & Constraint | Default | Notes |
|---|---|---|---|
| `q` | `string`, max 100 | — | Name, reg no, specialty, or city |
| `regNo` | `string`, max 40 | — | Normalized alphanumeric/hyphen exact or prefix match |
| `council` | `string`, max 20 (e.g. `NMC`, `DMC`, `MMC`, `KMC`, `TNMC`) | — | Optional council code |
| `specialty` | `string`, max 60 | — | Case-insensitive match |
| `city`, `state`, `district` | Same string constraints | — | Location filter |
| `verifiedOnly` | boolean coercion | `false` | `verificationStatus = 'VERIFIED'` only |
| `page`, `limit`, `lang` | `page: 1..500`, `limit: 1..50`, `lang: en\|hi` | `1`, `20`, `en` | Pagination |

**Response `data`:**
```json
{
  "data": {
    "items": [
      {
        "id": "doc_101",
        "nameEn": "Dr. Ananya Sharma",
        "nameHi": "डॉ. अनन्या शर्मा",
        "registrationNumber": "DMC-48219",
        "councilCode": "DMC",
        "councilNameEn": "Delhi Medical Council",
        "councilNameHi": "दिल्ली मेडिकल काउंसिल",
        "registrationYear": 2014,
        "qualifications": ["MBBS", "MD (Medicine)", "DM (Cardiology)"],
        "specialty": "Cardiology",
        "specialtyHi": "हृदय रोग",
        "verificationStatus": "VERIFIED",
        "hprLinked": true,
        "city": "New Delhi",
        "stateCode": "DL",
        "affiliations": [
          {
            "facilityId": "fac_aiims_del",
            "facilitySlug": "aiims-new-delhi",
            "facilityNameEn": "AIIMS New Delhi",
            "facilityNameHi": "एम्स नई दिल्ली",
            "roleEn": "Senior Consultant",
            "roleHi": "वरिष्ठ परामर्शदाता"
          }
        ],
        "source": "nmc",
        "lastVerifiedAt": "2026-12-27T11:00:00.000Z"
      }
    ]
  },
  "meta": {
    "requestId": "req_01j...",
    "timestamp": "2026-12-29T06:48:00.000Z",
    "source": "postgres",
    "degraded": false,
    "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
  },
  "error": null
}
```
*(No private phone numbers, home addresses, or government ID numbers are ever returned.)*

---

### 6.5 `GET /api/map/grid`

Serves **exclusively** pre-binned ~25 km × 25 km map cells for the India dot-matrix canvas. **Strict invariant:** outgoing Zod schema uses `.strict()` and **rejects any raw hospital row fields** (`name`, `address`, `phone`, `slug`, `hospitalIds`).

**Query Parameters (Zod):**
| Param | Type & Constraint | Default | Notes |
|---|---|---|---|
| `minLat`, `maxLat` | `number`, `6.5..37.5`, `minLat < maxLat` | `6.5`, `37.5` | Includes Lakshadweep & A&N |
| `minLng`, `maxLng` | `number`, `68.0..97.5`, `minLng < maxLng` | `68.0`, `97.5` | Includes A&N eastern islands |
| `mode` | `nearby \| blood \| doctor` | `nearby` | Visual weighting hint |
| `filters` | CSV of `emergency \| icu \| blood \| delivery \| sick_child \| dialysis` | — | Filters cell counts server-side |
| `group`, `component`, `inStockOnly` | Same as `/api/blood` | — | Active when `mode=blood` |
| `state`, `district` | Optional region filter | — | Narrows rendered cells |
| `lang` | `en \| hi` | `en` | Error text locale |

**Response `data`:**
```json
{
  "data": {
    "cellSizeKm": 25,
    "bounds": { "minLat": 6.5, "maxLat": 37.5, "minLng": 68.0, "maxLng": 97.5 },
    "cells": [
      {
        "cellId": "g25_126_305",
        "centerLat": 28.6004,
        "centerLng": 77.2248,
        "primaryStateCode": "DL",
        "primaryDistrictEn": "New Delhi",
        "primaryDistrictHi": "नई दिल्ली",
        "facilityCount": 48,
        "verifiedCount": 41,
        "emergencyCount": 36,
        "bloodBankCount": 14,
        "matchingBloodUnits": null,
        "isIsland": false
      },
      {
        "cellId": "g25_51_372",
        "centerLat": 11.6436,
        "centerLng": 92.7351,
        "primaryStateCode": "AN",
        "primaryDistrictEn": "South Andaman",
        "primaryDistrictHi": "दक्षिण अंडमान",
        "facilityCount": 5,
        "verifiedCount": 4,
        "emergencyCount": 3,
        "bloodBankCount": 2,
        "matchingBloodUnits": null,
        "isIsland": true
      }
    ],
    "maxFacilityCount": 48,
    "totalCells": 2
  },
  "meta": {
    "requestId": "req_01j...",
    "timestamp": "2026-12-29T06:48:00.000Z",
    "source": "redis",
    "degraded": false,
    "cacheTtlSeconds": 600
  },
  "error": null
}
```
*(Maximum server response cap: 6,000 cells, well above all populated ~25 km cells across India.)*

---

### 6.6 `GET /api/locations`

Provides cascading bilingual State/UT and District metadata (including **Lakshadweep `LD`** and **Andaman & Nicobar Islands `AN`**) with bounding boxes and centroids for map quick-jumps and pickers.

**Query Parameters (Zod):**
| Param | Type & Constraint | Default | Notes |
|---|---|---|---|
| `state` | `string`, optional state code (e.g., `MH`, `DL`, `LD`, `AN`) | — | Returns districts for that state |
| `q` | `string`, max 60 | — | Filters states/districts by EN or HI name |
| `includeCounts` | boolean coercion | `true` | Includes pre-aggregated facility counts |
| `lang` | `en \| hi` | `en` | Error text locale |

**Response `data`:**
```json
{
  "data": {
    "states": [
      {
        "code": "LD",
        "nameEn": "Lakshadweep",
        "nameHi": "लक्षद्वीप",
        "isUnionTerritory": true,
        "bbox": { "minLat": 8.15, "maxLat": 12.4, "minLng": 71.5, "maxLng": 74.1 },
        "center": { "lat": 10.5667, "lng": 72.6417 },
        "facilityCount": 6,
        "bloodBankCount": 1
      },
      {
        "code": "AN",
        "nameEn": "Andaman and Nicobar Islands",
        "nameHi": "अंडमान और निकोबार द्वीप समूह",
        "isUnionTerritory": true,
        "bbox": { "minLat": 6.7, "maxLat": 13.75, "minLng": 92.15, "maxLng": 94.0 },
        "center": { "lat": 11.6234, "lng": 92.7265 },
        "facilityCount": 12,
        "bloodBankCount": 2
      }
    ],
    "districts": [
      {
        "code": "AN-SOUTH-ANDAMAN",
        "stateCode": "AN",
        "nameEn": "South Andaman",
        "nameHi": "दक्षिण अंडमान",
        "center": { "lat": 11.6234, "lng": 92.7265 },
        "facilityCount": 8,
        "bloodBankCount": 2
      }
    ]
  },
  "meta": {
    "requestId": "req_01j...",
    "timestamp": "2026-12-29T06:48:00.000Z",
    "source": "redis",
    "degraded": false,
    "cacheTtlSeconds": 3600
  },
  "error": null
}
```
*(`districts` is `[]` when `state` and `q` are both omitted, keeping initial payload small until a state is picked.)*

---

### 6.7 `GET /api/stats/summary`

Platform KPI summary powering the hero strip and footer freshness notice.

**Query Parameters (Zod):** `lang` (`en | hi`, default `en`).

**Response `data`:**
```json
{
  "data": {
    "totalFacilities": 42810,
    "verifiedFacilities": 31204,
    "emergency24x7Count": 18640,
    "bloodBankCount": 3112,
    "activeBloodUnits": 89420,
    "ayushmanEmpaneledCount": 24180,
    "verifiedDoctorsCount": 154300,
    "statesAndUtsCovered": 36,
    "districtsCovered": 766,
    "gridCellsCount": 4912,
    "lastSyncedAt": "2026-12-29T04:00:00.000Z"
  },
  "meta": {
    "requestId": "req_01j...",
    "timestamp": "2026-12-29T06:48:00.000Z",
    "source": "redis",
    "degraded": false,
    "cacheTtlSeconds": 300
  },
  "error": null
}
```

### 6.8 Companion Operational Endpoint (Planned)
- `GET /api/health` — probes PostgreSQL (`SELECT 1`) and Upstash Redis (`PING`) with strict timeouts, returning `{ db, redis, demoModeEnabled }` inside `{ data, meta, error }`.

---

## 7. Security, Rate Limiting, Privacy & Observability

1. **SQL Injection Prevention:** Strictly parameterized Prisma tagged template `$queryRaw` / `Prisma.sql`. Sort keys and filter chips map through static `switch` allowlists—never string concatenation.
2. **Input & Output Validation:** Zod parses all inputs; `/api/map/grid` applies `.strict()` on output schema to guarantee zero accidental raw row leakage.
3. **Rate Limiting (Upstash Redis sliding window, fail-open on Redis timeout):**
   - `/api/map/grid`, `/api/locations`, `/api/stats/summary`: `120 req / min / IP`
   - `/api/facilities`, `/api/blood`, `/api/doctors`: `60 req / min / IP`
   - Future write endpoints (e.g., community stock report): `10 req / min / IP`
4. **Security Headers (`next.config.ts`):** `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: geolocation=(self), camera=(), microphone=()`, HSTS in production, and a strict CSP (`script-src 'self'`, `img-src 'self' data:`, `connect-src 'self'`).
5. **Secrets & Privacy Hygiene:** No secrets prefixed with `NEXT_PUBLIC_`; `src/lib/env.ts` validates server env at boot; doctor records omit personal contact data; error responses strip stack traces and DB constraint strings.
6. **Observability:** Structured single-line JSON logs containing `requestId`, `route`, `durationMs`, `source`, `degraded`, `fallbackReason`, `statusCode`. No patient search terms or coordinates logged in raw form at INFO level in production (coarse state/route metrics only).

---

## 8. Performance Budgets & Verification Targets

| Metric | Target |
|---|---|
| `GET /api/map/grid` (Redis HIT) | `< 60 ms` p95, `< 120 KB` gzipped |
| `GET /api/facilities` (PostGIS `ST_DWithin` w/ GiST) | `< 180 ms` p95 |
| Dot-Matrix `<canvas>` render (5,000 dots @ 2× DPR) | `< 16 ms` frame budget, hover hit-test `< 2 ms` |
| Mobile viewport horizontal overflow | `0 px` at `375 × 812` |
| Devanagari matra clipping | `0` clipped headings, nav items, tabs, chips, or empty states (verified in Playwright) |
| Test suite gates | `npx tsc --noEmit`, `eslint`, `vitest run`, `playwright test`, `next build` |
