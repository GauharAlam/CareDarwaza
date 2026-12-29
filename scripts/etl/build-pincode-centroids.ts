import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { findStateMeta } from "@/data/states-metadata";
import { isValidIndiaCoords, isValidIndianPincode } from "./csv-utils";
import {
  PINCODE_CENTROIDS_PATH,
  median,
  normalizeStateName,
} from "./pincode-centroids";

/** India Post "All India Pincode Directory" (GODL-India). */
const RESOURCE_ID = "5c2f62fe-5afa-4119-a499-fec9d604d5bd";
const PAGE_SIZE = 5000;
const PAUSE_MS = 400;

function readApiKey(): string | undefined {
  const fromEnv = process.env.DATA_GOV_IN_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return undefined;
  const match = /^DATA_GOV_IN_API_KEY=["']?([^"'\r\n]+)/m.exec(
    readFileSync(envPath, "utf8"),
  );
  return match?.[1]?.trim();
}

interface PostOfficePage {
  total?: number;
  records?: Array<Record<string, unknown>>;
}

/** Some post offices are plotted in the wrong state; ~20 km of slack is kept. */
const STATE_MARGIN_DEG = 0.2;

function isInsideState(stateName: string, lat: number, lng: number): boolean {
  const bbox = findStateMeta(stateName)?.bbox;
  if (!bbox) return true;
  return (
    lat >= bbox.minLat - STATE_MARGIN_DEG &&
    lat <= bbox.maxLat + STATE_MARGIN_DEG &&
    lng >= bbox.minLng - STATE_MARGIN_DEG &&
    lng <= bbox.maxLng + STATE_MARGIN_DEG
  );
}

interface PinEntry {
  lats: number[];
  lngs: number[];
  states: Map<string, number>;
}

async function main(): Promise<void> {
  const apiKey = readApiKey();
  if (!apiKey) {
    console.error("DATA_GOV_IN_API_KEY is required in environment or .env.local.");
    process.exit(1);
  }

  const pins = new Map<string, PinEntry>();
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (offset < total) {
    const url = new URL(`https://api.data.gov.in/resource/${RESOURCE_ID}`);
    url.searchParams.set("api-key", apiKey);
    url.searchParams.set("format", "json");
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(offset));
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`OGD_HTTP_${response.status}`);
    const page = (await response.json()) as PostOfficePage;
    if (typeof page.total === "number") total = page.total;
    const records = page.records ?? [];
    if (records.length === 0) break;

    for (const rec of records) {
      const pin = String(rec.pincode ?? "").trim();
      const lat = Number.parseFloat(String(rec.latitude ?? ""));
      const lng = Number.parseFloat(String(rec.longitude ?? ""));
      const stateName = String(rec.statename ?? "");
      if (!isValidIndianPincode(pin) || !isValidIndiaCoords(lat, lng)) continue;
      if (!isInsideState(stateName, lat, lng)) continue;
      const entry: PinEntry = pins.get(pin) ?? {
        lats: [],
        lngs: [],
        states: new Map(),
      };
      entry.lats.push(lat);
      entry.lngs.push(lng);
      const state = normalizeStateName(stateName);
      entry.states.set(state, (entry.states.get(state) ?? 0) + 1);
      pins.set(pin, entry);
    }
    offset += records.length;
    // data.gov.in answers 429 to bursts, so pages are fetched one at a time.
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }

  // A partial table would silently drop hospitals, so never write one.
  if (offset < total) throw new Error(`INCOMPLETE_DOWNLOAD_${offset}_OF_${total}`);

  const lines = [...pins.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pin, { lats, lngs, states }]) => {
      const state = [...states.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
      return `${pin},${median(lats).toFixed(4)},${median(lngs).toFixed(4)},${state}`;
    });
  mkdirSync(path.dirname(PINCODE_CENTROIDS_PATH), { recursive: true });
  writeFileSync(
    PINCODE_CENTROIDS_PATH,
    `pincode,latitude,longitude,state\n${lines.join("\n")}\n`,
  );
  console.info(
    JSON.stringify({ status: "ok", postOfficesRead: offset, pincodes: lines.length }),
  );
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : "UnknownError";
  console.error(`build-pincode-centroids failed (${message})`);
  process.exit(1);
});
