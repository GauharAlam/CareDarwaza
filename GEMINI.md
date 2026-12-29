# Project: CareDarwaza (Indian Healthcare Discovery Platform)

## Core Stack
- Next.js 15 (App Router), TypeScript (strict), Tailwind CSS v4, shadcn/ui, Lucide React
- PostgreSQL + PostGIS (Supabase) with Prisma ORM (`$queryRaw` for geospatial queries)
- Upstash Redis for caching blood stock, map grid cells, and summary stats
- Zod for all API inputs/outputs; Vitest + Playwright for automated verification

## Design System ("Indigo Meridian & Warm Coral")
- Page canvas: `#F7F8FA` | Accent wave blobs: `#E3ECF7`
- Primary hero dark card: `#0F1E3D` | Map card surface: `#16294D` | Elevated dark pills: `#1E3561`
- Primary CTA button: `#F97316` | Hindi subtitle accent on dark: `#FDBA74`
- Blood/Emergency indicator: `#F43F5E` | Verified/Available teal: `#14B8A6`
- Typography: `Fraunces` (display serif), `Plus Jakarta Sans` (UI), `Noto Sans Devanagari` (Hindi)

## Non-Negotiable Architecture Rules
1. Bilingual parity: Every nav item, hero heading, filter chip, and empty state must support English + Hindi cleanly without Devanagari matra clipping.
2. Map scalability: Never send raw hospital rows to the client map. Always serve pre-binned 25 km cells from `GET /api/map/grid`.
3. API contract: Validate every query/body with Zod and return `{ data, meta, error }`.
4. Graceful degradation: If Redis or an external government API times out, fall back cleanly to PostgreSQL rather than failing the request.
5. Verification loop: Run `npx tsc --noEmit` and relevant tests before finalizing any milestone.
