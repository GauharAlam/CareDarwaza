import { Prisma, PrismaClient } from "@prisma/client";
import { applyApprovedReports } from "../etl/approved-reports";
import { loadEnvLocalIfMissing } from "../load-env";

interface PendingReport {
  id: string;
  kind: "PHONE" | "TYPE" | "OTHER";
  suggested_value: string | null;
  note: string | null;
  created_at: Date;
  slug: string;
  name: string;
  district: string;
  state: string;
  phone: string | null;
  facility_type: string | null;
}

const USAGE = `Usage:
  npm run reports                    list reports waiting for review
  npm run reports -- approve <id>    accept a report and update the hospital
  npm run reports -- reject <id>     refuse a report`;

/** Visitors write these fields, so keep them from controlling the terminal. */
function printable(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
}

async function listPending(prisma: PrismaClient): Promise<void> {
  const reports = await prisma.$queryRaw<PendingReport[]>(Prisma.sql`
    SELECT r.id, r.kind, r.suggested_value, r.note, r.created_at,
           f.slug, f.name, f.district, f.state, f.phone, f.facility_type
    FROM facility_reports r
    INNER JOIN facilities f ON f.id = r.facility_id
    WHERE r.status = 'PENDING'
    ORDER BY r.created_at ASC
    LIMIT 100
  `);
  if (reports.length === 0) {
    console.info("No reports are waiting for review.");
    return;
  }
  for (const r of reports) {
    const change =
      r.kind === "PHONE"
        ? `phone: ${r.phone ?? "not known"} -> ${r.suggested_value}`
        : r.kind === "TYPE"
          ? `type: ${r.facility_type ?? "not known"} -> ${r.suggested_value}`
          : `message: ${printable(r.note ?? "")}`;
    console.info(
      `\n${r.id}  (${r.created_at.toISOString().slice(0, 10)})\n  ${r.name}, ${r.district}, ${r.state}  /hospital/${r.slug}\n  ${change}`,
    );
  }
  console.info(
    `\n${reports.length} waiting. Call a suggested phone number before you approve it.\n\n${USAGE}`,
  );
}

async function review(
  prisma: PrismaClient,
  id: string,
  status: "APPROVED" | "REJECTED",
): Promise<void> {
  const kind = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ kind: PendingReport["kind"] }>>(
      Prisma.sql`
        UPDATE facility_reports
        SET status = ${status}::"FacilityReportStatus", reviewed_at = NOW()
        WHERE id = ${id} AND status = 'PENDING'
        RETURNING kind
      `,
    );
    if (rows[0] && status === "APPROVED") await applyApprovedReports(tx);
    return rows[0]?.kind ?? null;
  });

  if (!kind) {
    console.error(`No waiting report has the id ${id}.`);
    process.exitCode = 1;
  } else if (status === "REJECTED") {
    console.info("Rejected. The hospital was not changed.");
  } else if (kind === "OTHER") {
    console.info(
      "Marked as done. Messages do not change a hospital by themselves.",
    );
  } else {
    console.info("Approved. The hospital now shows the new value.");
  }
}

async function main(): Promise<void> {
  loadEnvLocalIfMissing();
  const [action, id] = process.argv.slice(2);
  const isList = action === undefined || action === "list";
  if (!isList && !((action === "approve" || action === "reject") && id)) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient();
  try {
    if (isList) await listPending(prisma);
    else if (id) {
      await review(prisma, id, action === "approve" ? "APPROVED" : "REJECTED");
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  const errName = err instanceof Error ? err.name : "UnknownError";
  console.error(`review-reports failed (${errName})`);
  process.exit(1);
});
