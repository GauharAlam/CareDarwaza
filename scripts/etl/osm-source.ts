import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { findStateMeta, INDIA_STATES_AND_UTS } from "@/data/states-metadata";
import { haversineKm } from "@/lib/geo/grid";
import type { OsmElement } from "./osm-transform";
import { normalizeStateName, type PincodeCentroids } from "./pincode-centroids";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
/** Overpass gives each client about two slots; more only earns refusals. */
const PARALLEL_REQUESTS = 2;
const MAX_ATTEMPTS = 4;
const PAUSE_BETWEEN_REQUESTS_MS = 1_500;
const RETRY_DELAY_MS = 30_000;

/** Git-ignored. Saves a free public server from answering the same thing twice. */
const CACHE_DIR = path.resolve(process.cwd(), "data/osm-cache");
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** India in a few light requests: south, west, north, east, as "S,W,N,E". */
const BOXES = {
  a: "6,68,14,98",
  b: "14,68,20,98",
  c: "20,68,24,80",
  d: "20,80,24,98",
  e: "24,68,27.5,80",
  f: "24,80,27.5,98",
  g: "27.5,68,37.6,98",
} as const;

export interface OsmHospital {
  element: OsmElement;
  state: string;
  /** Null when neither its address nor its neighbours settle it. */
  district: string | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchBox(name: string, box: string): Promise<OsmElement[]> {
  const cachePath = path.join(CACHE_DIR, `${name}.json`);
  if (
    existsSync(cachePath) &&
    Date.now() - statSync(cachePath).mtimeMs < CACHE_MAX_AGE_MS
  ) {
    return JSON.parse(readFileSync(cachePath, "utf8")) as OsmElement[];
  }
  const query = `[out:json][timeout:90];
area["ISO3166-1"="IN"]["admin_level"="2"]->.india;
nwr["amenity"="hospital"]["name"](area.india)(${box});
out center tags;`;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(OVERPASS_URL, {
        method: "POST",
        headers: { "User-Agent": "hospital-directory-import/1.0" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(100_000),
      });
      if (!response.ok) throw new Error(`HTTP_${response.status}`);
      const json = (await response.json()) as {
        elements?: OsmElement[];
        remark?: string;
      };
      // Overpass reports a timeout inside a 200 answer that is cut short.
      if (json.remark) throw new Error("INCOMPLETE");
      const elements = json.elements ?? [];
      mkdirSync(CACHE_DIR, { recursive: true });
      writeFileSync(cachePath, JSON.stringify(elements));
      await sleep(PAUSE_BETWEEN_REQUESTS_MS);
      return elements;
    } catch (err) {
      if (attempt >= MAX_ATTEMPTS) {
        const reason = err instanceof Error ? err.message : "UNKNOWN";
        throw new Error(`OVERPASS_${name}_${reason}`);
      }
      await sleep(attempt * RETRY_DELAY_MS);
    }
  }
}

interface Point {
  lat: number;
  lng: number;
}

/** Finds the closest points quickly by looking only at nearby map squares. */
class NearbyIndex<T extends Point> {
  private readonly squares = new Map<string, T[]>();

  constructor(points: Iterable<T>) {
    for (const point of points) {
      const key = this.key(point.lat, point.lng);
      const square = this.squares.get(key);
      if (square) square.push(point);
      else this.squares.set(key, [point]);
    }
  }

  private key(lat: number, lng: number, dLat = 0, dLng = 0): string {
    return `${Math.floor(lat * 4) + dLat},${Math.floor(lng * 4) + dLng}`;
  }

  closest(lat: number, lng: number, count: number): T[] {
    const near: Array<{ point: T; km: number }> = [];
    for (const dLat of [-1, 0, 1]) {
      for (const dLng of [-1, 0, 1]) {
        for (const point of this.squares.get(this.key(lat, lng, dLat, dLng)) ?? []) {
          near.push({ point, km: haversineKm(lat, lng, point.lat, point.lng) });
        }
      }
    }
    return near
      .sort((a, b) => a.km - b.km)
      .slice(0, count)
      .map(({ point }) => point);
  }
}

/**
 * The PIN code table still files Telangana under Andhra Pradesh and Ladakh
 * under Jammu and Kashmir, but the PIN codes themselves tell them apart.
 */
function officialState(state: string, pincode: string): string | null {
  if (state === "andhra pradesh") {
    return pincode.startsWith("50") ? "Telangana" : "Andhra Pradesh";
  }
  if (state === "jammu and kashmir") {
    return pincode.startsWith("194") ? "Ladakh" : "Jammu and Kashmir";
  }
  return (
    INDIA_STATES_AND_UTS.find(({ nameEn }) => normalizeStateName(nameEn) === state)
      ?.nameEn ?? null
  );
}

function tidyDistrict(raw: string | undefined, state: string): string | null {
  const name = (raw ?? "")
    .split(/[;,]/)[0]!
    .replace(/\s+(district|dist\.?)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (name.length < 3 || !/^[A-Za-z .()-]+$/.test(name)) return null;
  if (findStateMeta(name) && name !== state) return null;
  const titled = name
    .toLowerCase()
    .replace(/(^|[\s(-])[a-z]/g, (letter) => letter.toUpperCase());
  // Delhi's districts are often written as just "South West".
  return state === "Delhi" && /^(north|south|east|west|central|new)( east| west)?$/i.test(titled)
    ? `${titled} Delhi`
    : titled;
}

const NEIGHBOURS = 5;

/**
 * Adds the state and district. An address that names them is right 99% of the
 * time. Otherwise the state comes from the closest PIN code areas, and the
 * district only when the five closest hospitals all agree on it.
 */
export function addRegions(
  elements: ReadonlyArray<OsmElement>,
  pincodes: PincodeCentroids,
): OsmHospital[] {
  const areas = new NearbyIndex(
    [...pincodes]
      .filter(([, area]) => area.state !== "na")
      .map(([pincode, area]) => ({ ...area, pincode })),
  );

  const located = elements.flatMap((element) => {
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (lat === undefined || lng === undefined) return [];
    const near = areas.closest(lat, lng, NEIGHBOURS);
    if (near.length === 0) return [];
    const tagged = normalizeStateName(element.tags?.["addr:state"] ?? "");
    // Near a border, the address decides between the states on either side.
    const area = near.find((item) => item.state === tagged) ?? near[0]!;
    const state = officialState(area.state, area.pincode);
    if (!state) return [];
    const district = tidyDistrict(element.tags?.["addr:district"], state);
    return [{ element, lat, lng, state, district }];
  });

  const labelled = new NearbyIndex(located.filter(({ district }) => district));
  return located.map(({ element, lat, lng, state, district }) => {
    if (district) return { element, state, district };
    const near = labelled.closest(lat, lng, NEIGHBOURS);
    const candidate = near[0]?.district ?? null;
    const agreed =
      near.length === NEIGHBOURS &&
      near.every((item) => item.district === candidate && item.state === state);
    return { element, state, district: agreed ? candidate : null };
  });
}

/** Every named hospital in India on OpenStreetMap. Fails if any part fails. */
export async function fetchOsmElements(): Promise<OsmElement[]> {
  const queue = Object.entries(BOXES);
  // Hospitals on the edge of two boxes come back twice.
  const out = new Map<string, OsmElement>();
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      for (const element of await fetchBox(...next)) {
        out.set(`${element.type}/${element.id}`, element);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, worker));
  return [...out.values()].sort(
    (a, b) => a.type.localeCompare(b.type) || a.id - b.id,
  );
}
