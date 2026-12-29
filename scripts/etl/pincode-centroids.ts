import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { haversineKm } from "@/lib/geo/grid";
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

const MIN_GROUP_SIZE = 4;
const MIN_OUTLIER_KM = 65;
const OUTLIER_SPREAD_FACTOR = 6;

/**
 * PIN codes with the same first four digits are neighbours, but the India Post
 * data puts a few of them hundreds of km away (Noida's 201303 near Kanpur).
 * Moves those to the middle of their group. A group that really covers a wide
 * area, as in the Himalayas, has a large spread and is left alone.
 */
export function repairOutliers(
  centroids: PincodeCentroids,
): Map<string, PincodeCentroid> {
  const groups = new Map<string, Array<[string, PincodeCentroid]>>();
  for (const entry of centroids) {
    const key = entry[0].slice(0, 4);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const out = new Map(centroids);
  for (const group of groups.values()) {
    if (group.length < MIN_GROUP_SIZE) continue;
    const lat = median(group.map(([, c]) => c.lat));
    const lng = median(group.map(([, c]) => c.lng));
    const km = group.map(([, c]) => haversineKm(c.lat, c.lng, lat, lng));
    const limit = Math.max(MIN_OUTLIER_KM, median(km) * OUTLIER_SPREAD_FACTOR);
    group.forEach(([pin, centroid], index) => {
      if (km[index]! > limit) out.set(pin, { ...centroid, lat, lng });
    });
  }
  return out;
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
  return repairOutliers(parsePincodeCentroids(readFileSync(filePath, "utf8")));
}

/**
 * State of the PIN code area closest to a point, or null when none is near or
 * its state is unknown. Good enough to tell Delhi from Faridabad.
 */
export function nearestPincodeState(
  centroids: PincodeCentroids,
  lat: number,
  lng: number,
): string | null {
  const WINDOW_DEG = 0.3;
  let best = Number.POSITIVE_INFINITY;
  let state: string | null = null;
  for (const c of centroids.values()) {
    if (Math.abs(c.lat - lat) > WINDOW_DEG || Math.abs(c.lng - lng) > WINDOW_DEG) {
      continue;
    }
    const km = haversineKm(lat, lng, c.lat, c.lng);
    if (km < best) {
      best = km;
      state = c.state;
    }
  }
  return state && state !== "na" ? state : null;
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
