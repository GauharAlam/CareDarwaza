# CareDarwaza — Production Deployment Guide (Vercel + Supabase + Upstash Redis)

This runbook deploys **CareDarwaza** with **zero demo data leakage**, **PostGIS + `pg_trgm` indexes**, **Upstash Redis caching & rate limiting**, and a **daily Vercel Cron** blood-stock sync job.

---

## 1. Prerequisites
- A **Supabase** project (Mumbai `ap-south-1` region recommended for low Indian latency)
- An **Upstash Redis** database (`ap-south-1` / Mumbai or Singapore)
- A **Vercel** account connected to your GitHub repository
- Node.js `>= 20` locally for Prisma migrations & ETL ingestion

---

## 2. Enable `postgis` & `pg_trgm` in Supabase

Open **Supabase Dashboard → SQL Editor** and run:

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Verify installed extensions
SELECT extname, extversion
FROM pg_extension
WHERE extname IN ('postgis', 'pg_trgm');
```

> **Tip:** Both migrations also include `CREATE EXTENSION IF NOT EXISTS`, so running this first guarantees permissions and availability on your Supabase role.

---

## 3. Configure Database URLs & Run Migrations

From **Supabase → Settings → Database → Connection string**, grab both URLs:
- **`DATABASE_URL`** (Transaction Pooler, port `6543` — used by Vercel serverless functions):
  ```text
  postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&options=-c%20statement_timeout%3D5000
  ```
- **`DIRECT_URL`** (Direct / Session mode, port `5432` — used by Prisma CLI migrations & ETL):
  ```text
  postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres
  ```

Export them in your terminal (or load via `.env.local`) and apply both baseline + hardening-index migrations:

```bash
export DATABASE_URL="postgresql://..."
export DIRECT_URL="postgresql://..."

npx prisma migrate deploy
npx prisma migrate status
```

> **Release migration 4 and its code together.** New code on the old schema returns 503 (it reads `facilities.location_approximate`). Older code on the new schema returns 500 for hospitals whose phone is `NULL`. Apply the migration, then deploy straight away.

Expected applied migrations:
1. `20261229000000_init_caredarwaza` (`postgis`, `pg_trgm`, tables, GIST, initial GIN, triggers, India bbox checks)
2. `20261229120000_hardening_indexes` (functional `LOWER()`/`UPPER()` B-tree, `(latitude, longitude)`, partial positive stock, additional `gin_trgm_ops` indexes)
3. `20261229130000_enable_rls_and_lock_data_api` (row-level security, no direct Data API access)
4. `20261229140000_approximate_location_and_optional_phone` (`location_approximate` flag; missing phone numbers become `NULL` instead of `108`)
5. `20261229150000_unknown_type_and_facility_reports` (`facility_type` may be `NULL` when the source does not say who runs a hospital; new `facility_reports` table)

After migration 5, run `npm run sync:datagov` once. Until then, hospitals of unknown type still carry the old `GOVERNMENT` label. Release the code first or together with the sync: older code returns 500 for hospitals whose type is `NULL`.

---

## 4. Load Real `data.gov.in` CSV & Build the 25 km Grid

1. Download the official National Identification Number (**NIN**) / **data.gov.in** Health Facilities CSV (GODL-India license) and save it locally under `./data/nin-hospitals.csv` (`/data/` is git-ignored).
   Or pull the National Hospital Directory straight from the data.gov.in API (needs `DATA_GOV_IN_API_KEY`):

   ```bash
   npm run sync:datagov -- --dry-run   # counts only, writes nothing
   npm run sync:datagov && npm run etl:grid
   ```

   About two thirds of those rows have no coordinates. They are placed at the centre of their PIN code area using `scripts/etl/data/pincode-centroids.csv` and flagged `location_approximate`, and the app then shows no distance for them. Rows whose coordinates are more than 50 km from their own PIN code area are treated the same way. The table is built from India Post's All India Pincode Directory (data.gov.in, GODL-India). Refresh it with `npm run etl:pincodes`.
   The same applies to points that are clearly a city or town default (shared by 3 or more PIN codes, or by 4 or more different hospitals) and to points that lie in another state.

   **OpenStreetMap:** the government list has no hospital in Delhi and misses many private ones, so hospitals for all of India also come from OpenStreetMap. Refresh both sources together:

   ```bash
   npm run sync:osm -- --dry-run     # counts only, writes nothing
   npm run sync:nin -- --dry-run     # same, for the NIN list
   npm run sync:hospitals            # data.gov.in, OpenStreetMap, NIN list, then the map grid
   ```

   Always run `sync:osm` after `sync:datagov`. A hospital in both lists is kept once: the government row gains the exact position, phone and website from the map, and `sync:datagov` alone would undo that. The rows are licensed under ODbL, so keep the "© OpenStreetMap contributors" credit on the site.

   **NIN list:** `sync:nin` adds public hospitals, health centres and dispensaries from "NIN Health Facilities" on data.gov.in (GODL-India). Always run it last. It fills gaps in hospitals the site already has and adds the rest. Sub centres are left out because they have no doctor or beds. The portal dates this list to 2019.

   `npm run etl:website-phones` looks for missing phone numbers on the hospitals' own websites and saves them in `scripts/etl/data/website-phones.csv`; `sync:osm` applies them.
2. Run the streaming ETL ingestion + PostGIS `ST_SnapToGrid` rebuild:

```bash
npm run etl:hospitals -- ./data/nin-hospitals.csv && npm run etl:grid
```

3. Update planner statistics so PostgreSQL immediately picks GIST/GIN/B-tree indexes:

```bash
psql "$DIRECT_URL" -c "ANALYZE facilities; ANALYZE blood_centres; ANALYZE blood_stock; ANALYZE doctors; ANALYZE map_grid_cells;"
```

4. Check `./data/etl-rejects/<timestamp>.csv` for any quarantined rows (invalid coords, out-of-India bbox, bad PIN, duplicate NIN).

*(Optional staging/dev seed only — never run against real production data unless explicitly intended:)*
```bash
npm run db:seed
# If NODE_ENV=production intentionally (staging DB), requires --confirm-seed:
npx tsx scripts/etl/seed-dev.ts --confirm-seed
```

### Reviewing visitor reports

Visitors can send a phone number, a hospital type or a message from any hospital page. Nothing changes until you approve it:

```bash
npm run reports                    # list what is waiting
npm run reports -- approve <id>    # update the hospital
npm run reports -- reject <id>
```

Call a suggested number before approving it. Approved phone numbers and types are applied again after every import, so a sync does not undo them. Messages change nothing by themselves. No details about the sender are stored.

---

## 5. Configure Upstash Redis & Vercel Environment Variables

Generate strong random secrets locally:

```bash
openssl rand -hex 32   # use for CRON_SECRET
openssl rand -hex 32   # use for HEALTH_CHECK_TOKEN
```

Set all required variables in **Vercel Dashboard → Project Settings → Environment Variables** (Production & Preview), or via Vercel CLI:

```bash
vercel env add DATABASE_URL production
vercel env add DIRECT_URL production
vercel env add UPSTASH_REDIS_REST_URL production
vercel env add UPSTASH_REDIS_REST_TOKEN production
vercel env add CRON_SECRET production
vercel env add HEALTH_CHECK_TOKEN production
vercel env add ABDM_CLIENT_ID production
vercel env add ABDM_CLIENT_SECRET production
vercel env add ERAKTKOSH_API_KEY production
vercel env add GOV_BLOOD_API_URL production
vercel env add NMC_API_KEY production
vercel env add NMC_API_URL production
vercel env add NEXT_PUBLIC_SITE_URL production   # e.g. https://caredarwaza.in
vercel env add ALLOW_DEMO_DATASET production     # MUST be "false"
```

---

## 6. Deploy & Verify Daily Cron

Push to `main` (GitHub Actions `.github/workflows/ci.yml` validates `prisma`, `tsc`, `lint`, `test`, and `build`) or deploy directly:

```bash
vercel --prod
```

`vercel.json` runs functions in Tokyo (`hnd1`), next to the Supabase database (`ap-northeast-1`). Change `regions` if the database moves. It also registers the daily blood-stock sync job:
- **Path:** `/api/cron/sync-blood-stock`
- **Schedule:** `0 1 * * *` (once a day at 01:00 UTC). Vercel's Hobby plan rejects deployments with more frequent crons; on Pro, use `0 * * * *` once a live blood-stock source is connected.
- **Auth:** Vercel automatically sends `Authorization: Bearer ${CRON_SECRET}` on scheduled invocations.

---

## 7. Production Smoke Tests

Replace `https://caredarwaza.in` with your deployed domain:

```bash
SITE="https://caredarwaza.in"

# 1. Public health check (must return HTTP 200, status: "ok", NO internal latencies/reasons)
curl -fsS "$SITE/api/health" | jq .

# 2. Authenticated diagnostics check (returns DB & Redis latency/ok status)
curl -fsS -H "Authorization: Bearer $HEALTH_CHECK_TOKEN" "$SITE/api/health" | jq .

# 3. KPI summary (must show source: "postgres" or "redis", degraded: false)
curl -fsS "$SITE/api/stats/summary" | jq .

# 4. Pre-binned 25 km map grid (must NOT include raw facility names/phones/addresses)
curl -fsS "$SITE/api/map/grid?minLat=6.5&maxLat=37.5&minLng=68&maxLng=97.5&mode=nearby" \
  | jq '{cells: (.data.cells | length), source: .meta.source, firstKeys: (.data.cells[0] | keys)}'

# 5. Facilities, blood & doctor smoke checks
curl -fsS "$SITE/api/facilities?q=AIIMS%20Patna&filters=emergency,icu" | jq '.meta, (.data.items | length)'
curl -fsS "$SITE/api/blood?group=O%2B&component=FFP" | jq '.meta, .data.summary'
curl -fsS "$SITE/api/doctors?verifiedOnly=true&limit=5" | jq '.meta, (.data.items | length)'

# 6. Validation & security header checks
curl -s -o /dev/null -w "bad_lat=%{http_code}\n" "$SITE/api/facilities?lat=999"
curl -sI "$SITE/" | grep -iE "content-security-policy|x-frame-options|x-content-type-options|strict-transport-security|referrer-policy"

# 7. Cron endpoint protection (401 without secret, 200 with secret)
curl -s -o /dev/null -w "cron_unauth=%{http_code}\n" "$SITE/api/cron/sync-blood-stock"
curl -fsS -H "Authorization: Bearer $CRON_SECRET" "$SITE/api/cron/sync-blood-stock" | jq .
```

After loading production scale data, run the `EXPLAIN (ANALYZE, BUFFERS)` checks documented in [QUERY_PLAN_CHECK.md](./QUERY_PLAN_CHECK.md) to confirm GiST, GIN `pg_trgm`, and functional B-tree index usage.

---

## 8. Rollback Checklist
- **App regression:** Roll back instantly via **Vercel → Deployments → Promote Previous Deployment**.
- **Schema change:** Never edit an applied migration (`database-geo.md`); ship a forward-fix migration via `npx prisma migrate deploy`.
- **Redis outage:** No rollback needed — CareDarwaza degrades cleanly to PostgreSQL and bounded in-memory rate limiting.
- **External API outage:** e-RaktKosh and NMC adapters trip a circuit breaker after 3 failures/60 s and serve PostgreSQL snapshots automatically.
