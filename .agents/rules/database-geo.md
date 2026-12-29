---
trigger: glob
globs: "prisma/**, src/server/**, scripts/etl/**"
description: "PostGIS geospatial indexing, query safety, and ETL data hygiene rules."
---
- Validate all Indian coordinates against bounding box lat `6.5..37.5`, lng `68.0..97.5` before inserting.
- Always parameterize Prisma `$queryRaw` queries; never interpolate user input into raw SQL.
- Use PostGIS `ST_DWithin` on `geography(Point, 4326)` with GIST indexes for nearby searches.
- Never alter existing applied migration files; create new migrations instead.
