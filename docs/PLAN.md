# CareDarwaza — Product Specification & Delivery Plan

> **Bilingual tagline:** *Trusted healthcare across India, at your doorstep.* / *भारत भर में भरोसेमंद स्वास्थ्य सेवा, आपके दरवाज़े पर।*

CareDarwaza is a fast, bilingual (English + Hindi) Indian healthcare discovery platform built on **Next.js 15 (App Router)**, **TypeScript (strict)**, **Tailwind CSS v4**, **Supabase PostgreSQL + PostGIS**, **Prisma ORM**, and **Upstash Redis**. It serves citizens, caregivers, and emergency attendants searching for verified care, live blood availability, or registered doctors—including island territories (Lakshadweep and Andaman & Nicobar Islands).

---

## 1. Non-Negotiable Principles & Design System

### Architecture Guardrails (from `GEMINI.md` & `.agents/rules/`)
1. **Bilingual Parity (EN + HI):** Every navigation item, hero heading, mode tab, filter chip, map tooltip, status badge, validation message, and empty state renders in English and Hindi with **zero Devanagari matra clipping**.
   - Body line-height floor for Hindi: `1.55–1.65`; heading line-height floor: `1.28–1.38` (never `leading-none` or tight fixed heights on Devanagari text).
   - Generous `padding-block` on pills, tabs, and filter chips; `overflow-visible` on inline Devanagari containers so upper (`ि ी े ै ं ँ`) and lower (`ु ू ृ ्`) matras remain intact.
   - Language preference syncs via `?lang=en|hi` URL parameter and a cookie so SSR avoids hydration flicker.
2. **Map Scalability:** Never send raw facility rows to the client map. The map consumes **only** pre-binned ~25 km × 25 km grid cells from `GET /api/map/grid`.
3. **Strict API Contract:** Every API route validates input queries/bodies **and** outgoing payloads with Zod and returns `{ data, meta, error }`.
4. **Graceful Degradation:** On Upstash Redis or external government API timeout, requests degrade cleanly to PostgreSQL with `meta.degraded: true` and a safe `meta.fallbackReason` code rather than failing the request.
5. **URL-Synced State & Mobile Safety:** Mode, search query, `lang`, `state`, `district`, `cell`, active filters, blood group/component, doctor council, and `page` stay synchronized to URL search params. Zero horizontal overflow at **375 px** mobile width.
6. **HiDPI Canvas & Strict Typing:** All HTML5 `<canvas>` rendering scales by `window.devicePixelRatio`. No `any` anywhere in the codebase.

### Visual Identity — "Indigo Meridian & Warm Coral"
| Token | Hex | Usage |
|---|---|---|
| Canvas | `#F7F8FA` | Primary page background |
| Wave Accent | `#E3ECF7` | Subtle organic wave blobs on light canvas |
| Hero Dark Card | `#0F1E3D` | Primary hero container, dark headers |
| Map Card Surface | `#16294D` | Interactive India dot-matrix map card |
| Elevated Dark Pill | `#1E3561` | Mode switcher, region jump pills, map controls |
| Primary CTA | `#F97316` | Primary search button, active cell highlight ring |
| Hindi Accent (on dark) | `#FDBA74` | Warm Hindi subtitle accent inside dark cards |
| Blood / Emergency | `#F43F5E` | Blood-centre map dots, emergency & critical stock alerts |
| Verified / Available | `#14B8A6` | Verified badge, healthy blood stock, ABDM/NMC match |

**Typography (`next/font/google`):** `Fraunces` (display serif), `Plus Jakarta Sans` (UI sans), `Noto Sans Devanagari` (Hindi).

---

## 2. Information Architecture & URL State Model

| Route | Purpose | Key URL Params |
|---|---|---|
| `/` | Unified CareDarwaza discovery workspace: Hero + 3-mode switcher + KPI strip + Dot-Matrix India Map + filterable results list | `mode`, `lang`, `q`, `state`, `district`, `lat`, `lng`, `radiusKm`, `cell`, `filters`, `group`, `component`, `inStockOnly`, `regNo`, `council`, `specialty`, `verifiedOnly`, `page`, `sort` |
| `/facilities/[id]` | Full facility profile: capability matrix, emergency helplines, blood stock table, linked doctors, nearby facilities (`ST_DWithin`), community freshness report | `lang` |
| `/emergency` | High-contrast urgent triage view: 108/112/104 national helplines, nearest 24×7 Emergency & Trauma facilities, rapid blood group jump | `lang`, `lat`, `lng`, `group` |

*(Mode switching on `/` also supports deep-linking cleanly to `/?mode=nearby`, `/?mode=blood`, and `/?mode=doctor` so every search is shareable on WhatsApp/SMS in low-bandwidth contexts.)*

---

## 3. User Journeys (All 3 Modes)

### Mode 1: Hospitals near me / पास में (`mode=nearby`)

**Primary user:** Patient, family member, or ambulance attendant looking for an appropriate hospital immediately or planning care.

**Core Entry Points & Controls:**
1. **Free-text search:** Facility name (English or Hindi), 6-digit Indian PIN code (e.g., `110029`), city/town, or locality.
2. **Use my location / मेरा स्थान:** Browser Geolocation API request with a clear explanation before prompting.
   - If denied, unavailable, or outside India (`lat ∉ [6.5, 37.5]` or `lng ∉ [68.0, 97.5]`): non-blocking bilingual inline notice that keeps manual PIN/State+District search active without dead ends.
3. **Cascading State + District Picker:** Populated via `GET /api/locations`; selecting a State narrows District choices, zooms/focuses the dot-matrix map to that region's bounding box, and syncs `?state=...&district=...`.
4. **Clinical Capability Filter Chips** (multi-select AND semantics, synced as `?filters=emergency,icu`):
   | Key | English Label | Hindi Label | Schema Predicate |
   |---|---|---|---|
   | `emergency` | Emergency | आपातकालीन | `is_24x7_emergency = true` |
   | `icu` | ICU bed | आईसीयू बेड | `icu_beds > 0` |
   | `blood` | Blood | रक्त सुविधा | `has_blood_bank = true` |
   | `delivery` | Delivery | प्रसव सुविधा | `has_delivery_ward = true` |
   | `sick_child` | Sick child | बीमार बच्चा | `has_pediatric_icu = true` |
   | `dialysis` | Dialysis | डायलिसिस | `has_dialysis = true` |
5. **Secondary Refinements:** Facility ownership (`GOVERNMENT`, `PRIVATE`, `TRUST`, `AIIMS_TERTIARY`, `COMMUNITY_HEALTH_CENTER`, `BLOOD_BANK_STANDALONE`), `Ayushman PM-JAY`, `Verified only`.

**Step-by-Step Journey:**
1. User lands on `/` (`mode=nearby`), sees KPI summary strip from `/api/stats/summary` and pre-binned India dot-matrix map from `/api/map/grid`.
2. User enters a PIN code, clicks "Use my location", chooses State + District, toggles capability chips (e.g., `Delivery` + `Sick child`), **or** clicks a dot on the India map (`?cell=g25_...`).
3. Client fetches `GET /api/facilities` (paginated, sorted by distance when `lat/lng` provided, otherwise verified + capability relevance) and updates `GET /api/map/grid` with matching filters so map dot counts stay synchronized.
4. Result card displays bilingual name, verified badge (`#14B8A6`), facility type, distance (km), matched capability tags, 24×7 emergency flag, bed/ICU snapshot (with honesty timestamp), tap-to-call emergency phone, and "View details / विवरण देखें".
5. Tapping a card opens `/facilities/[id]` with full address, map coordinates, blood inventory snapshot, linked verified doctors, nearby facilities within 25 km via PostGIS `ST_DWithin`, and a "Report outdated info / पुरानी जानकारी की रिपोर्ट करें" control.

**Empty & Degraded States:**
- **Zero matches:** Bilingual message showing active filters + one-click actions: *"Clear cell filter"*, *"Expand radius to 50 km"*, or *"Show nearest emergency hospitals"*.
- **Redis timeout:** Invisible to user except subtle `meta.degraded` telemetry (optional discreet "Live snapshot / लाइव स्नैपशॉट" status pill).
- **Government API unavailable:** Falls back cleanly to PostgreSQL; displays last-verified timestamp clearly.

---

### Mode 2: Find blood / रक्त (`mode=blood`)

**Primary user:** Caregiver needing urgent blood units for surgery, trauma, thalassaemia, dengue platelets, or postpartum haemorrhage.

**Core Entry Points & Controls:**
1. **Blood Group Selector** (single-select, prominent `#F43F5E`-accented chips, mobile 4×2 grid):
   - `A+` (`A_POS`), `A-` (`A_NEG`), `B+` (`B_POS`), `B-` (`B_NEG`), `AB+` (`AB_POS`), `AB-` (`AB_NEG`), `O+` (`O_POS`), `O-` (`O_NEG`)
2. **Component Selector:**
   | Key | English Label | Hindi Label | Adapter Aliases |
   |---|---|---|---|
   | `WHOLE_BLOOD` | Whole Blood | संपूर्ण रक्त | `WB`, `Whole Blood` |
   | `PRBC` | PRBC | पीआरबीसी | `Packed Red Cells`, `RBC` |
   | `PLATELETS` | Platelets | प्लेटलेट्स | `RDP`, `SDP`, `PLT` |
   | `PLASMA` | Plasma | प्लाज़्मा | `FFP`, `Fresh Frozen Plasma` |
3. **Location & Freshness Controls:** Geolocation / State+District / map cell click, search by blood bank name/PIN, `In stock only / केवल उपलब्ध` toggle (defaults to `true` with option to view zero-stock centres to call ahead).

**Step-by-Step Journey:**
1. User selects `mode=blood` (or taps the emergency Blood quick-trigger from the hero card).
2. Map emphasizes `#F43F5E` blood-centre dots; hovering shows blood centre count per 25 km cell.
3. User picks e.g. `O-` + `Platelets` and sets city/State+District or geolocation.
4. Client calls `GET /api/blood`. Server checks Upstash Redis (short TTL, 60 s) → optionally queries the configured `BloodStockProvider` (`e-RaktKosh` adapter with strict timeout) → falls back cleanly to PostgreSQL `blood_inventory`.
5. Results display:
   - Blood centre / hospital name (EN + HI) and facility link
   - Large, scannable **unit count** + stock tier badge:
     - `AVAILABLE` (`#14B8A6`, ≥ 6 units)
     - `LOW` (amber, 2–5 units)
     - `CRITICAL` (`#F43F5E`, 1 unit)
     - `UNAVAILABLE` (slate, 0 units)
   - **Freshness timestamp** (both relative, e.g., *"14 min ago / 14 मिनट पहले"*, and exact IST timestamp), plus explicit **Stale warning** banner when `> 6 hours` old (`> 24 hours` elevated warning: *"Call centre to confirm before travelling"*).
   - **Provider source indicator** (`e-RaktKosh`, `Postgres snapshot`, or `Demo dataset` in local dev) and one-tap call action.

**Empty & Degraded States:**
- If exact blood group + component has 0 nearby units: prompt user to relax component (e.g., show `WHOLE_BLOOD` or `PRBC` alternatives), widen radius, or call **104 / 108** Blood Helpline.
- If `e-RaktKosh` times out: return PostgreSQL snapshot with `meta.degraded: true`, `meta.fallbackReason: "PROVIDER_TIMEOUT"`, and a calm bilingual notice: *"Showing last synced stock from database. Please confirm by phone. / डेटाबेस से अंतिम सिंक किया गया स्टॉक दिखाया जा रहा है। कृपया फोन द्वारा पुष्टि करें।"*

---

### Mode 3: Check a doctor / डॉक्टर (`mode=doctor`)

**Primary user:** Patient verifying whether a doctor holds an active medical council registration before a consultation, second opinion, or procedure.

**Core Entry Points & Controls:**
1. **Multi-field search bar:** Doctor name (English/Hindi), **NMC / State Medical Council registration number** (exact or prefix, normalized case-insensitively), specialty, or city.
2. **State Medical Council / NMC selector** (e.g., `NMC / MCI`, `DMC` Delhi, `MMC` Maharashtra, `KMC` Karnataka, `TNMC` Tamil Nadu, `WBMC` West Bengal, `UPMC` Uttar Pradesh, etc.).
3. **Specialty filter** (searchable dropdown/chips) + **State / District picker** + **Verified only / केवल सत्यापित** toggle.

**Step-by-Step Journey:**
1. User selects `mode=doctor`.
2. User enters a registration number (e.g., `DMC-84215`), doctor name, or specialty + city.
3. Client calls `GET /api/doctors`. Server validates input, checks Redis cache, optionally calls `DoctorVerificationProvider` (`NMC` / `ABDM HPR` adapter with timeout) for direct registration-number lookups, and falls back to the PostgreSQL `doctors` snapshot.
4. Doctor card shows:
   - Full name (EN + HI where available), primary qualifications (`MBBS`, `MD`, `MS`, `DNB`, `DM`, `MCh`), specialty
   - **Registration number + Council + Year of registration**
   - **Verification badge** (registry status ONLY—never an endorsement or quality rating):
     - `VERIFIED` (`#14B8A6`): *Verified in registry / रजिस्ट्री में सत्यापित*
     - `PENDING` (amber): *Verification pending / सत्यापन लंबित*
     - `SUSPENDED` / `REVOKED` (`#F43F5E`): *Suspended / निलंबित* or *Revoked / रद्द*
     - `UNVERIFIED` (slate): *Unverified snapshot / असत्यापित रिकॉर्ड*
   - Linked CareDarwaza facilities (clickable to `/facilities/[id]`)
   - `lastVerifiedAt` + source label (`NMC IMR`, `ABDM HPR`, `Demo`).
5. **Privacy & Trust Guardrail:** Never expose private personal phone numbers, residential addresses, Aadhaar/PAN, or raw HPR credentials—only public registry metadata and institutional clinic affiliations.

**Empty & Degraded States:**
- No matching registration number: bilingual explanation reminding users to check council prefix/year differences (e.g., `MCI-` vs `NMC-` vs state prefix) and clarifying that absence from the cached snapshot does not automatically imply invalidity.

---

## 4. Interactive India Dot-Matrix Map (~25 km Pre-Binned Cells)

### Rendering Architecture
- **Container:** Dark `#16294D` map card with `#1E3561` elevated pills for region jumps, layer legend, and zoom controls.
- **Renderer:** HTML5 `<canvas>` scaled by `window.devicePixelRatio` (`ResizeObserver` + DPR redraw) for razor-sharp rendering on Retina/HiDPI displays at 60 fps.
- **Projection:** Clean equirectangular/Mercator-adjusted projection fitted to **lat `6.5°N .. 37.5°N`**, **lng `68.0°E .. 97.5°E`**, explicitly preserving:
  - **Mainland India** (Kanyakumari ~8.08°N to Ladakh ~37.1°N, Gujarat ~68.2°E to Arunachal Pradesh ~97.4°E)
  - **Lakshadweep Islands** (~8.2°N–12.3°N, 71.6°E–74.0°E)
  - **Andaman & Nicobar Islands** (~6.75°N–13.7°N, 92.2°E–94.0°E, incl. Indira Point)
- **Subtle Basemap Context:** Lightweight static coastline/landmass vector path (mainland + Lakshadweep + A&N polygons) stroked subtly at low opacity behind the dots so island dots never appear lost in empty space.
- **Region Quick-Jump Pills** (keyboard-accessible): `All India`, `Delhi NCR`, `Maharashtra`, `Karnataka`, `Tamil Nadu`, `Uttar Pradesh`, `West Bengal`, `Rajasthan`, `Kerala`, `Gujarat`, `Assam / NE`, `Lakshadweep`, `Andaman & Nicobar`.

### Visual Encoding & Interaction
- **Cell Size:** Pre-binned **~25 km × 25 km** equal-width metric grid cells (exact math documented in `docs/ARCHITECTURE.md`).
- **Dot Types:**
  - **Regular dots (Facilities):** Cool sky/teal luminosity (`#5B7FA6` → `#14B8A6` for high verified share); radius gently scaled by `log10(facilityCount + 1)` clamped to prevent overlap.
  - **Blood-centre dots (`#F43F5E`):** Any cell with `bloodBankCount > 0` renders a `#F43F5E` dot (in `nearby` mode: crisp coral-red core/ring; in `blood` mode: `#F43F5E` takes visual priority and dims non-blood cells slightly so blood access gaps are immediately obvious).
  - **Selected cell:** Crisp `#F97316` outer ring + subtle pulse when active.
  - **Island accessibility:** Minimum hit radius of `14 px` in screen coordinates so sparse island cells (e.g., Kavaratti, Agatti, Port Blair, Car Nicobar) remain effortless to hover and tap on mobile and desktop.
- **Hover Tooltip:** Positioned smoothly inside card bounds (never overflowing viewport), displaying cell label/primary district+state, total facilities, verified count, emergency count, blood centres, and hint *"Click to filter / फ़िल्टर करने के लिए क्लिक करें"*.
- **Click-to-Filter:** Clicking a dot sets `?cell=<cellId>` (clicking again toggles off), calls `GET /api/facilities` (or `/api/blood`) scoped to that 25 km cell, and displays an active removable pill above the results list.
- **Accessibility Fallback:** Companion State+District picker and keyboard-navigable summary table/landmark aria-label provide full screen-reader parity alongside the canvas.
- **Scalability Rule:** Even with 70,000+ raw Indian facilities, a 25 km India grid produces only **~4,500–5,500 populated cells max**, keeping gzipped `/api/map/grid` payloads small (< 120 KB unfiltered, far smaller when filtered/zoomed).

---

## 5. Data Ingestion Strategy

### 5.1 Static / Batch Open-Data Sources (`scripts/etl/`)
| Dataset | Source | License | Target Tables | Refresh Cadence |
|---|---|---|---|---|
| Health facilities & hospitals | `data.gov.in` National Hospital Directory & Ministry of Health CSVs | GODL-India (Government Open Data License) | `facilities`, `locations` | Weekly / monthly batch |
| Curated Indian healthcare & district datasets | **AIKosh** GODL CSV exports | GODL-India | `facilities`, `locations` | On release / monthly |
| India administrative States/Districts & centroids | LGD (Local Government Directory) / `data.gov.in` | GODL-India | `locations` | Quarterly |

**Mandatory Provenance & Attribution:** Every ingested row stores `source`, `sourceDatasetId`, `sourceRecordId`, `license` (`"GODL-India"`), and `ingestedAt`, and the footer/data-sources sheet cites exact open-government attribution.

**Data Hygiene Pipeline:**
1. Stream CSVs in chunks (zero full-file RAM buffering for multi-hundred-MB datasets).
2. Normalize Unicode (NFC for Devanagari, trimmed ASCII digits), title-case, PIN code (`^[1-9][0-9]{5}$`), phone numbers, and boolean capability flags.
3. **India Bounding-Box Gate:** Strictly validate `lat ∈ [6.5, 37.5]` and `lng ∈ [68.0, 97.5]`. Rows with missing, swapped (`lat > 60`), `(0, 0)`, or out-of-bounds coordinates go to `data/etl-rejects/<runId>.csv` with explicit reason codes (`INVALID_COORDS`, `OUT_OF_INDIA_BBOX`, `MISSING_NAME`, `BAD_PINCODE`).
4. **Hindi Name Parity:** Use official Hindi column when present; otherwise run a deterministic transliteration/glossary fallback (hospital suffixes like *PHC / CHC / District Hospital / प्राथमिक स्वास्थ्य केंद्र*) and flag `nameHiQuality = 'GENERATED' | 'VERIFIED'` for future review.
5. **Deduplication:** Match on normalized `hfrId` first, then `(pincode, normalized_name_slug, distance < 250 m)`.
6. **Atomic Grid Rebuild:** After upsert, recompute the `map_grid_cells` ~25 km summary table transactionally (staging swap or `REFRESH MATERIALIZED VIEW CONCURRENTLY`) and invalidate Redis map/stats keys.

### 5.2 Swappable Live Provider Adapters (`src/server/providers/`)

All external integrations sit behind strict TypeScript interfaces with **zero anti-bot/CAPTCHA scraping**—only official APIs, authorized partner endpoints, or sanctioned open-data dumps.

#### A. `BloodStockProvider`
```ts
export interface BloodStockProvider {
  readonly name: "eraktkosh" | "postgres" | "demo";
  fetchBloodStock(
    query: BloodQuery,
    ctx: { signal: AbortSignal; requestId: string }
  ): Promise<ProviderResult<BloodStockRecord[]>>;
}
```
- **`ERaktKoshAdapter`:** Activated only when `GOV_BLOOD_API_URL` is configured. Sends `AbortSignal.timeout(GOV_API_TIMEOUT_MS)` (default 1500 ms), maps e-RaktKosh component aliases (`FFP` → `PLASMA`, `Packed Red Cells` → `PRBC`, etc.), and trips a lightweight in-memory/Redis circuit breaker after consecutive failures.
- **`PostgresBloodStockAdapter`:** Always-ready fallback querying `blood_inventory` joined to `facilities`. Sets `degraded: true` when invoked as a fallback from a timed-out live provider.
- **`DemoBloodStockAdapter`:** Enabled **strictly** when `ALLOW_DEMO_DATASET=true` (local dev/tests without a live Postgres DB). Production refuses demo mode unless explicitly opted in.

#### B. `DoctorVerificationProvider`
```ts
export interface DoctorVerificationProvider {
  readonly name: "nmc" | "abdm_hpr" | "postgres" | "demo";
  searchDoctors(
    query: DoctorQuery,
    ctx: { signal: AbortSignal; requestId: string }
  ): Promise<ProviderResult<DoctorRecord[]>>;
  verifyRegistration(
    regNo: string,
    council: string,
    ctx: { signal: AbortSignal; requestId: string }
  ): Promise<ProviderResult<DoctorRecord | null>>;
}
```
- **`NmcRegistryAdapter`:** Official/partner endpoint adapter for NMC Indian Medical Register lookups when `NMC_API_URL` is configured.
- **`AbdmHprAdapter`:** Official ABDM Healthcare Professionals Registry (HPR) adapter when `ABDM_HPR_API_URL` and sandbox/production credentials are configured.
- **`PostgresDoctorAdapter`:** Fallback querying synced `doctors` + `doctor_facilities` tables, preserving `lastVerifiedAt` and `verificationStatus`.
- **`DemoDoctorAdapter`:** Local dev/tests only (`ALLOW_DEMO_DATASET=true`).

---

## 6. Reconciliation with Existing Repo Scaffold

Before the `/plan` prompt arrived, the workspace received an initial partial scaffold (`package.json`, `tsconfig.json`, `prisma/schema.prisma`, `prisma/migrations/20261229000000_init_postgis/migration.sql`, `vitest.config.ts`, `playwright.config.ts`). **No `src/` files exist yet.** On approval:
1. Upgrade `next` from `15.5.4` to the latest patched `15.x` version to resolve **CVE-2025-66478**.
2. Align the unapplied baseline schema before running any migration against Supabase:
   - Rename `Hospital` → `Facility` (`facilities` table) and add capability flags (`hasDeliveryWard`, `hasPediatricIcu`, `hasDialysis`), provenance fields (`source`, `sourceDatasetId`, `sourceRecordId`, `license`, `ingestedAt`).
   - Add `PLASMA` to `BloodComponent` (normalizing `FFP` → `PLASMA` in ETL/adapters while keeping `componentSubtype` optional for `FFP`/`RDP`/`SDP`).
   - Add `Doctor`, `DoctorFacility`, and `LocationDistrict` tables.
   - Replace/supplement `map_grid_25km` with `map_grid_cells` (indexed integer `latIdx`/`lngIdx` grid key, `facilityCount`, `verifiedCount`, `emergencyCount`, `bloodBankCount`, `deliveryCount`, `sickChildCount`, `dialysisCount`, `icuCount`, `primaryState`, `primaryDistrict`).
   - *(Once applied to any database, follow `.agents/rules/database-geo.md`: never alter applied migrations; create new ones.)*

---

## 7. Phased Execution Roadmap & Verification Gates

| Phase | Scope | Verification Gate |
|---|---|---|
| **P1 — Foundation** | Upgrade Next 15, align Prisma PostGIS schema + seed/demo fixture, env/config, bilingual i18n dictionary, `globals.css` tokens, fonts, security headers | `npx prisma validate`, `npx prisma generate`, `npx tsc --noEmit` |
| **P2 — Backend & Adapters** | Zod schemas, `{ data, meta, error }` helper, Redis cache + timeout/circuit wrapper, `BloodStockProvider` & `DoctorVerificationProvider` adapters, PostGIS repositories, all 7 REST API routes | Vitest unit + contract tests (bbox bounds, Zod validation, Redis timeout fallback, zero raw rows on `/api/map/grid`, SQL injection safety) |
| **P3 — UI Shell & Map** | Responsive Indigo Meridian layout, EN/HI switcher, 3-mode hero, KPI strip, capability chips, HiDPI `<canvas>` India Dot-Matrix Map (incl. Lakshadweep & A&N), tooltip & click-to-filter | `npx tsc --noEmit`, visual screenshot review at 1440px & 375px |
| **P4 — Modes & Detail Views** | Hospitals nearby list, Blood finder UI, Doctor verification UI, `/facilities/[id]`, `/emergency`, URL param sync, bilingual empty/degraded states | Vitest component tests + Playwright E2E across all 3 modes |
| **P5 — ETL Pipeline** | `scripts/etl/` streaming cleaner for `data.gov.in`/AIKosh CSVs, India bbox & PIN gate, reject log, dedupe, `map_grid_cells` rebuild script | Vitest ETL hygiene tests with malformed/island/duplicate fixtures |
| **P6 — Hardening & Audit** | Run read-only `security-auditor` subagent, fix findings, verify Devanagari matra clipping & 375px overflow in Playwright, `npm run build` | Clean `tsc --noEmit`, `eslint`, `vitest`, `playwright`, `next build` |

---

## 8. Out of Scope for v1 (Explicit Non-Goals)
- Patient accounts, appointment booking, prescriptions, or telemedicine chat (avoids PHI/DPDP compliance burden in v1 discovery MVP).
- Real-time bed reservation or hospital admin portal (future authenticated phase).
- Paid ranking/ads that bias emergency or verification ordering.
- Bypassing anti-bot protections or scraping non-public portals.
