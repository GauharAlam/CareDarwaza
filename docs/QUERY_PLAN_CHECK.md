# CareDarwaza — PostGIS & `pg_trgm` `EXPLAIN ANALYZE` Verification Guide

> **Environment note:** Local PostgreSQL/PostGIS is not installed in this macOS workspace, so the migration indexes (`20261229000000_init_caredarwaza` + `20261229120000_hardening_indexes`) were audited statically against every `$queryRaw` query. Run the statements below against your Supabase PostgreSQL instance after `npx prisma migrate deploy && npx tsx scripts/etl/seed-dev.ts`.

## 1. Nearby Facilities (`ST_DWithin` on GiST `geom`)

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT f.id, f.name,
  ROUND((ST_Distance(f.geom, ST_SetSRID(ST_MakePoint(77.2100, 28.5672), 4326)::geography) / 1000.0)::numeric, 2) AS distance_km
FROM facilities f
WHERE ST_DWithin(
  f.geom,
  ST_SetSRID(ST_MakePoint(77.2100, 28.5672), 4326)::geography,
  25000
)
AND f.has_emergency = true
AND f.has_icu = true
ORDER BY distance_km ASC
LIMIT 20;
```

**Expected plan:** `Index Scan using facilities_geom_gist_idx on facilities f` (never `Seq Scan` at production scale).

## 2. Trigram Fuzzy Search (`pg_trgm` `%` operator + GIN indexes)

```sql
SET LOCAL pg_trgm.similarity_threshold = 0.25;

EXPLAIN (ANALYZE, BUFFERS)
SELECT f.id, f.name, similarity(f.name, 'AIIMS Patna') AS sim
FROM facilities f
WHERE f.name % 'AIIMS Patna'
   OR f.name_hi % 'AIIMS Patna'
   OR f.city % 'AIIMS Patna'
   OR f.district % 'AIIMS Patna'
ORDER BY sim DESC
LIMIT 20;
```

**Expected plan:** `BitmapOr` combining `Bitmap Index Scan on facilities_name_trgm_idx`, `facilities_name_hi_trgm_idx`, `facilities_city_trgm_idx`, and `facilities_district_trgm_idx`.

*(Ensure `ANALYZE facilities; ANALYZE blood_centres; ANALYZE doctors; ANALYZE map_grid_cells;` is run after initial bulk ETL ingestion; on tiny < 200 row dev tables Postgres may legitimately prefer `Seq Scan` because the whole table fits in 1–2 pages.)*

## 3. Facility Detail Slug Lookup (Functional Index)

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM facilities
WHERE id = 'aiims-patna' OR LOWER(slug) = 'aiims-patna'
LIMIT 1;
```

**Expected plan:** `BitmapOr` using `facilities_pkey` and `facilities_lower_slug_idx`.

## 4. Exact ~25 km `cellId` Filter (Composite B-tree `(latitude, longitude)`)

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, name FROM facilities
WHERE latitude >= 25.322 AND latitude < 25.548
  AND longitude >= 85.001 AND longitude < 85.250;
```

**Expected plan:** `Index Scan using facilities_lat_lng_idx on facilities`.

## 5. Recommended Connection-Level Safeguard
Append `?options=-c%20statement_timeout%3D5000` (or configure `statement_timeout = '5s'` on the Supabase app role) so timed-out API queries never run indefinitely on PostgreSQL.
