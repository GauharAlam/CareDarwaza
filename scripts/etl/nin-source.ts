import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * "NIN Health Facilities with Geo Code" on data.gov.in (GODL-India): every
 * public health facility with a National Identification Number.
 */
export const NIN_RESOURCE_ID = "0dfebd78-bac4-44be-9291-025a983323f4";

export interface NinRecord {
  srno?: unknown;
  health_facility_name?: unknown;
  address?: unknown;
  street?: unknown;
  landmark?: unknown;
  locality?: unknown;
  pincode?: unknown;
  landline_number?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  facility_type?: unknown;
  state_name?: unknown;
  district_name?: unknown;
  taluka_name?: unknown;
}

const CACHE_DIR = path.resolve(process.cwd(), "data/nin-cache");
const CACHE_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;
const PARALLEL_REQUESTS = 5;
const ATTEMPTS = 6;

async function fetchPage(
  apiKey: string,
  offset: number,
  limit: number,
): Promise<{ total: number; records: NinRecord[] }> {
  const url = new URL(`https://api.data.gov.in/resource/${NIN_RESOURCE_ID}`);
  url.searchParams.set("api-key", apiKey);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      const json = (await response.json()) as { total?: number; records?: NinRecord[] };
      if (typeof json.total === "number" && Array.isArray(json.records)) {
        // The portal sometimes answers with only part of a page.
        if (json.records.length >= Math.min(limit, json.total - offset)) {
          return { total: json.total, records: json.records };
        }
      }
    } catch {
      // Retried below. The error is not shown because it can contain the key.
    }
    if (attempt === ATTEMPTS) throw new Error(`NIN_PAGE_FAILED at ${offset}`);
    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
  }
}

/** All rows of the list. Pages are kept for a day, so a rerun is quick. */
export async function fetchNinRecords(apiKey: string): Promise<NinRecord[]> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const { total } = await fetchPage(apiKey, 0, 1);
  const offsets = Array.from(
    { length: Math.ceil(total / PAGE_SIZE) },
    (_, index) => index * PAGE_SIZE,
  );
  const pages: NinRecord[][] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: PARALLEL_REQUESTS }, async () => {
      while (next < offsets.length) {
        const index = next++;
        const offset = offsets[index]!;
        const file = path.join(CACHE_DIR, `${total}-${offset}.json`);
        if (existsSync(file) && Date.now() - statSync(file).mtimeMs < CACHE_MS) {
          pages[index] = JSON.parse(readFileSync(file, "utf8")) as NinRecord[];
          continue;
        }
        const { records } = await fetchPage(apiKey, offset, PAGE_SIZE);
        writeFileSync(file, JSON.stringify(records));
        pages[index] = records;
      }
    }),
  );
  return pages.flat();
}
