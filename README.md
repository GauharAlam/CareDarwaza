# CareDarwaza

CareDarwaza एक bilingual Indian healthcare discovery platform है। यह users को hospitals, emergency services, blood banks aur doctors ko location, state/district, service aur language ke basis par search aur compare karne me help karta hai.

यह project Next.js 15, PostgreSQL + PostGIS, Prisma aur Upstash Redis par built hai. Interface English aur Hindi dono languages ko support karta hai.

## Key Features

- **Hospital discovery:** Location, name, state/district aur emergency/ICU/blood/delivery/pediatric/dialysis services ke basis par search.
- **Bilingual interface:** English aur Hindi display, Hindi metadata aur Devanagari-friendly typography.
- **Emergency finder:** 24x7 aur emergency capability wale facilities ke saath national helplines (108, 112, 104) provide karta hai.
- **Blood search:** Blood group aur blood component ke basis par blood bank aur stock availability lookup.
- **Doctor search:** Specialty, state/district aur verification status ke basis par doctor directory.
- **Interactive map:** Raw hospital records ke bajay pre-binned 25 km grid cells serve karta hai.
- **Facility reports:** Visitors phone number, facility type ya correction report kar sakte hain; changes admin approval ke baad hi apply hoti hain.
- **Approximate locations:** Agar exact location unavailable ho, PIN code centre use hota hai aur location ko clearly approximate mark kiya jata hai.
- **Graceful degradation:** Redis ya external government APIs unavailable hon to PostgreSQL fallback aur clear degraded metadata milta hai.

## Tech Stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 15 App Router |
| Language | TypeScript (strict) |
| UI | React 19, Tailwind CSS v4, shadcn/ui, Radix UI, Lucide React |
| Database | PostgreSQL, PostGIS, Prisma |
| Cache | Upstash Redis |
| Validation | Zod |
| Testing | Vitest, Testing Library, Playwright |
| Deployment | Vercel, Supabase |

## Core Architecture

- Public API responses standard envelope ke andar return hoti hain:

  ```json
  {
    "data": {},
    "meta": {},
    "error": null
  }
  ```

- `/api/map/grid` only pre-binned `MapGridCell` data return karta hai; browser ko raw hospital names, addresses ya phone numbers nahi milte.
- PostgreSQL/PostGIS parameterized geospatial queries ke saath facilities aur distance data handle karta hai.
- Redis cache aur rate limiting ke liye optional/best-effort fallback ke saath use hota hai.
- Government source aur external API failures ke baad app database snapshot par fallback karta hai.
- Production me demo data disabled rehta hai. `ALLOW_DEMO_DATASET` ko sirf local preview/testing ke liye enable karna chahiye.

Detailed technical documentation:

- [Architecture](docs/ARCHITECTURE.md)
- [Deployment guide](docs/DEPLOY.md)
- [Query-plan verification](docs/QUERY_PLAN_CHECK.md)
- [Project plan](docs/PLAN.md)

## Project Structure

```text
src/
  app/                  # Pages and API route handlers
  components/           # Discovery UI, map, cards and shared components
  data/                 # Preview data and state metadata
  hooks/                # React Query/API hooks
  lib/                  # Validators, helpers and API utilities
  server/               # Database, cache and repository logic
scripts/
  etl/                  # Data.gov.in, OSM, PIN code and map-grid ETL jobs
  reports/              # Facility report review CLI
prisma/
  schema.prisma         # Database models and enums
  migrations/           # PostgreSQL/PostGIS migrations
tests/
  unit/                 # Vitest unit tests
  api/                  # API contract tests
  e2e/                  # Playwright browser tests
docs/                   # Architecture, deployment and verification notes
```

## Local Setup

### 1. Prerequisites

- Node.js 20 or newer
- PostgreSQL database with PostGIS and `pg_trgm` support
- Prisma-compatible `DIRECT_URL` and runtime `DATABASE_URL`
- Optional: Upstash Redis and government API credentials

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

```bash
cp .env.example .env.local
```

Environment variables ka detailed list `.env.example` me available hai. Local development ke minimum requirements:

```dotenv
DATABASE_URL="postgresql://..."
DIRECT_URL="postgresql://..."
ALLOW_DEMO_DATASET="true"
```

Production me `ALLOW_DEMO_DATASET` ko `"false"` rakhna chahiye aur required database/Redis secrets configure karne chahiye.

### 4. Generate Prisma client and run migrations

```bash
npm run prisma:generate
npx prisma migrate deploy
```

### 5. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Data Sources and ETL

- **data.gov.in:** Hospital and pincode data for Indian health facilities.
- **OpenStreetMap:** Additional hospitals; ODbL source credit required on the UI.
- **India Post / data.gov.in pincode directory:** PIN-code centroid fallback.
- **e-RaktKosh / configured government adapter:** Blood stock integration where available.
- **NMC / ABDM / configured provider:** Doctor verification integration where available.

Common import commands:

```bash
npm run sync:datagov
npm run sync:osm
npm run sync:nin
npm run sync:hospitals
npm run etl:grid
npm run etl:pincodes
npm run db:seed
```

Use `sync:hospitals` for a complete data.gov.in + OSM + NIN sync followed by map-grid rebuild.

## Available Scripts

```bash
npm run dev             # Start Next.js development server
npm run build           # Generate Prisma client and build the app
npm run start           # Start the production server
npm run typecheck       # Run TypeScript validation
npm run lint            # Run Next.js lint
npm test                # Run Vitest tests
npm run test:e2e        # Run Playwright tests
npm run prisma:validate # Validate Prisma schema
npm run prisma:generate # Generate Prisma client
npm run sync:hospitals  # Sync data.gov.in, OSM and the NIN list, then rebuild the grid
npm run reports         # Review pending facility reports
```

## Verification

Before a milestone or deployment, run:

```bash
npm run prisma:validate
npm run typecheck
npm test
npm run build
npm run test:e2e
```

## Public API Overview

| Endpoint | Purpose |
| --- | --- |
| `GET /api/facilities` | Search and filter healthcare facilities |
| `GET /api/facilities/[id]` | Fetch facility details |
| `POST /api/facilities/[id]/reports` | Submit a correction report |
| `GET /api/blood` | Search blood stock |
| `GET /api/doctors` | Search registered doctors |
| `GET /api/map/grid` | Fetch pre-binned 25 km map grid cells |
| `GET /api/locations` | Fetch location metadata |
| `GET /api/stats/summary` | Fetch summary statistics |
| `GET /api/health` | Public or authenticated health diagnostics |
| `GET /api/cron/sync-blood-stock` | Protected scheduled blood-stock sync |

All API inputs and outputs are Zod-validated, and list routes use the `{ data, meta, error }` response contract.

## Production Deployment

Deploy on Vercel with Supabase PostgreSQL/PostGIS and Upstash Redis. Full environment variable, migration, data import, cron aur smoke-test instructions ke liye [docs/DEPLOY.md](docs/DEPLOY.md) dekhein.

## Safety and Data Quality

- Missing phone numbers ko national helpline ke saath confuse nahi kiya jata.
- Unknown facility ownership ko guess nahi kiya jata.
- Approximate coordinates ko UI me identify kiya jata hai.
- Visitor reports review aur approval ke baad hi data update karte hain.
- Approved reports sync/import ke baad bhi source changes se override protected rehte hain.
