-- The importer stored GOVERNMENT whenever the source did not say who runs a
-- hospital. Unknown is now NULL. Re-run the data.gov.in sync to correct old rows.
ALTER TABLE "facilities" ALTER COLUMN "facility_type" DROP NOT NULL;

-- Corrections sent by visitors. Nothing here is public: an owner reviews each
-- report before it changes a hospital (npm run reports).
CREATE TYPE "FacilityReportKind" AS ENUM ('PHONE', 'TYPE', 'OTHER');
CREATE TYPE "FacilityReportStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "facility_reports" (
  "id" TEXT NOT NULL,
  "facility_id" TEXT NOT NULL,
  "kind" "FacilityReportKind" NOT NULL,
  "suggested_value" TEXT,
  "note" TEXT,
  "status" "FacilityReportStatus" NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMP(3),

  CONSTRAINT "facility_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "facility_reports_facility_id_fkey" FOREIGN KEY ("facility_id")
    REFERENCES "facilities"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "facility_reports_length_chk" CHECK (
    char_length(COALESCE("suggested_value", '')) <= 40
    AND char_length(COALESCE("note", '')) <= 500
  )
);

CREATE INDEX "facility_reports_status_created_at_idx"
  ON "facility_reports" ("status", "created_at");
CREATE INDEX "facility_reports_facility_id_status_idx"
  ON "facility_reports" ("facility_id", "status");

-- Same lock-down as every other table: server-side access only.
ALTER TABLE public."facility_reports" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."facility_reports" FROM anon, authenticated;
