import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isValidIndiaCoords, isValidIndianPincode } from "./csv-utils";

/**
 * PIN code -> approximate centre, built by `npm run etl:pincodes` from the
 * India Post "All India Pincode Directory" on data.gov.in (GODL-India).
 */
export const PINCODE_CENTROIDS_PATH = path.resolve(
  process.cwd(),
  "scripts/etl/data/pincode-centroids.csv",
);

export interface PincodeCentroid {
  lat: number;
  lng: number;
  /** State the PIN belongs to, normalized with `normalizeStateName`. */
  state: string;
}

export type PincodeCentroids = ReadonlyMap<string, PincodeCentroid>;

export type LocateResult =
  | { ok: true; coords: { lat: number; lng: number } }
  | { ok: false; reason: "INVALID_PINCODE" | "PINCODE_NOT_LOCATED" | "PINCODE_STATE_MISMATCH" };

/** Older or merged names that mean the same state in the two datasets. */
const STATE_ALIASES: Record<string, string> = {
  orissa: "odisha",
  pondicherry: "puducherry",
  uttaranchal: "uttarakhand",
  chattisgarh: "chhattisgarh",
  "dadra and nagar haveli": "dadra and nagar haveli and daman and diu",
  "daman and diu": "dadra and nagar haveli and daman and diu",
  "the dadra and nagar haveli and daman and diu":
    "dadra and nagar haveli and daman and diu",
  "nct of delhi": "delhi",
  // Split off in 2019 and 2014: older hospital rows still use the parent state.
  ladakh: "jammu and kashmir",
  telangana: "andhra pradesh",
};

export function normalizeStateName(raw: string): string {
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return STATE_ALIASES[key] ?? key;
}

export function median(values: ReadonlyArray<number>): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? Number.NaN;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[mid - 1] ?? Number.NaN) + upper) / 2;
}

export function parsePincodeCentroids(csv: string): PincodeCentroids {
  const out = new Map<string, PincodeCentroid>();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const [pin = "", rawLat = "", rawLng = "", state = ""] = line.split(",");
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!isValidIndianPincode(pin) || !isValidIndiaCoords(lat, lng)) continue;
    out.set(pin, { lat, lng, state });
  }
  return out;
}

export function loadPincodeCentroids(
  filePath: string = PINCODE_CENTROIDS_PATH,
): PincodeCentroids {
  if (!existsSync(filePath)) {
    throw new Error("PINCODE_CENTROIDS_MISSING: run `npm run etl:pincodes`.");
  }
  return parsePincodeCentroids(readFileSync(filePath, "utf8"));
}

/**
 * A PIN that belongs to a different state than the hospital claims is a typo in
 * the source, so it is rejected rather than pinned hundreds of km away.
 */
export function locateByPincode(
  centroids: PincodeCentroids,
  pincode: string,
  rawState: string,
): LocateResult {
  if (!isValidIndianPincode(pincode)) {
    return { ok: false, reason: "INVALID_PINCODE" };
  }
  const centroid = centroids.get(pincode);
  if (!centroid) return { ok: false, reason: "PINCODE_NOT_LOCATED" };
  if (normalizeStateName(rawState) !== centroid.state) {
    return { ok: false, reason: "PINCODE_STATE_MISMATCH" };
  }
  return { ok: true, coords: { lat: centroid.lat, lng: centroid.lng } };
}
