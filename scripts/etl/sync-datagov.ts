import { PrismaClient } from "@prisma/client";
import { loadEnvLocalIfMissing } from "../load-env";
import { applyApprovedReports } from "./approved-reports";
import {
  findPlaceholderPoints,
  resolveLocation,
  transformRecord,
  type NormalizedRow,
} from "./datagov-transform";
import { loadPincodeCentroids } from "./pincode-centroids";
import { upsertFacilities } from "./upsert-facilities";

const PAGE_SIZE = 500;
const CHUNK_SIZE = 500;
const PARALLEL_REQUESTS = 5;

interface DataGovHospitalResponse {
  total?: number;
  count?: number;
  records?: Array<Record<string, unknown>>;
}

function getArgValue(prefix: string): string | undefined {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  loadEnvLocalIfMissing();

  const dryRun = process.argv.includes("--dry-run");
  const maxArg = getArgValue("--max-records=");
  const maxRecords = maxArg ? Number.parseInt(maxArg, 10) : Number.POSITIVE_INFINITY;
  const apiKey = process.env.DATA_GOV_IN_API_KEY?.trim();
  const resourceId =
    process.env.DATAGOV_HOSPITALS_RESOURCE_ID?.trim() ||
    "98fa254e-c5f8-4910-a19b-4828939b477d";

  if (!apiKey) {
    console.error("DATA_GOV_IN_API_KEY is required in environment or .env.local.");
    process.exit(1);
  }
  if (!dryRun && !process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required unless --dry-run is specified.");
    process.exit(1);
  }

  const pincodes = loadPincodeCentroids();
  // Long bulk writes can stall on the transaction pooler, so skip it if we can.
  const prisma = dryRun
    ? null
    : new PrismaClient({
        datasourceUrl: process.env.DIRECT_URL || process.env.DATABASE_URL,
      });
  const seenKeys = new Set<string>();
  const seenSlugs = new Set<string>();
  const rejectCounts: Record<string, number> = {};
  const chunk: NormalizedRow[] = [];
  // Rows placed by PIN code wait until every precisely located row is in, so an
  // approximate duplicate can never replace an exact one.
  const all: Array<Record<string, unknown>> = [];
  const corrected: Array<Record<string, unknown>> = [];
  const byPincode: Array<Record<string, unknown>> = [];

  let placeholders: ReadonlySet<string> = new Set();
  let totalAvailable = Number.POSITIVE_INFINITY;
  let totalRead = 0;
  let totalAccepted = 0;
  let totalApproximate = 0;
  let totalUpserted = 0;
  let typeUnknown = 0;
  const statesSeen = new Set<string>();

  const flush = async (): Promise<void> => {
    if (prisma && chunk.length > 0) {
      await upsertFacilities(prisma, chunk, {
        name: "data.gov.in",
        datasetId: resourceId,
        license: "GODL-India",
      });
      totalUpserted += chunk.length;
    }
    chunk.length = 0;
  };

  const processRecord = async (rec: Record<string, unknown>): Promise<void> => {
    const result = transformRecord(
      rec,
      seenKeys,
      seenSlugs,
      pincodes,
      placeholders,
    );
    if (!result.ok) {
      rejectCounts[result.reason] = (rejectCounts[result.reason] ?? 0) + 1;
      return;
    }
    totalAccepted += 1;
    if (result.row.locationApproximate) totalApproximate += 1;
    if (result.row.facilityType === null) typeUnknown += 1;
    statesSeen.add(result.row.state);
    chunk.push(result.row);
    if (chunk.length >= CHUNK_SIZE) await flush();
  };

  try {
    const fetchPage = async (offset: number, limit: number) => {
      const url = new URL(`https://api.data.gov.in/resource/${resourceId}`);
      url.searchParams.set("api-key", apiKey);
      url.searchParams.set("format", "json");
      url.searchParams.set("limit", String(limit));
      url.searchParams.set("offset", String(offset));

      const response = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        throw new Error(`OGD_HTTP_${response.status}`);
      }
      const json = (await response.json()) as DataGovHospitalResponse;
      return {
        total: json.total,
        records: Array.isArray(json.records) ? json.records : [],
      };
    };

    const first = await fetchPage(0, Math.min(PAGE_SIZE, maxRecords));
    all.push(...first.records);
    if (typeof first.total === "number") totalAvailable = first.total;
    const wanted = Math.min(totalAvailable, maxRecords);
    // Rows are handled in source order below, so the result does not depend on
    // which request finishes first.
    for (let start = all.length; start < wanted; ) {
      const batch: Array<ReturnType<typeof fetchPage>> = [];
      while (batch.length < PARALLEL_REQUESTS && start < wanted) {
        batch.push(fetchPage(start, Math.min(PAGE_SIZE, wanted - start)));
        start += PAGE_SIZE;
      }
      const pages = await Promise.all(batch);
      for (const page of pages) all.push(...page.records);
      if (pages.some((page) => page.records.length === 0)) break;
    }
    totalRead = all.length;

    // Placeholder points only show up when all rows are compared.
    placeholders = findPlaceholderPoints(all);
    for (const rec of all) {
      const location = resolveLocation(rec, pincodes, placeholders);
      if (location.ok && location.basis === "corrected") corrected.push(rec);
      else if (location.ok && location.basis === "pincode") byPincode.push(rec);
      else await processRecord(rec);
    }

    for (const rec of corrected) await processRecord(rec);
    for (const rec of byPincode) await processRecord(rec);
    await flush();
    const correctionsReapplied = prisma ? await applyApprovedReports(prisma) : 0;

    console.info(
      JSON.stringify({
        status: "ok",
        dryRun,
        resourceId,
        totalAvailableInPortal: Number.isFinite(totalAvailable) ? totalAvailable : null,
        totalRead,
        totalAccepted,
        totalApproximate,
        coordsNotTrusted: corrected.length,
        placeholderPoints: placeholders.size,
        totalUpserted,
        correctionsReapplied,
        typeUnknown,
        statesCovered: statesSeen.size,
        rejectCounts,
      }),
    );
  } finally {
    if (prisma) await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  const errName = err instanceof Error ? err.name : "UnknownError";
  console.error(`sync-datagov failed (${errName})`);
  process.exit(1);
});
