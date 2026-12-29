import { createHash } from "node:crypto";
import type { FacilityType } from "@prisma/client";
import { findStateMeta, INDIA_STATES_AND_UTS } from "@/data/states-metadata";
import { haversineKm } from "@/lib/geo/grid";
import { isValidIndiaCoords, isValidIndianPincode, slugify } from "./csv-utils";
import {
  findPlaceholderPoints,
  resolveLocation,
  type NormalizedRow,
} from "./datagov-transform";
import { mapFacilityType } from "./facility-type";
import type { NinRecord } from "./nin-source";
import type { OsmHospital } from "./osm-source";
import {
  findPincodeOverrides,
  isNotAHospital,
  nameKey,
  parseIndianPhones,
} from "./osm-transform";
import {
  locateByPincode,
  median,
  nearestPincodeState,
  normalizeStateName,
  type PincodeCentroid,
  type PincodeCentroids,
} from "./pincode-centroids";

/** How big a public facility is. Two entries of different size are two places. */
export type Level = "primary" | "chc" | "hospital" | "dispensary" | "named";

/**
 * What each source type is called on the site. Left out on purpose: sub centres
 * (no doctor or beds) and post partum units (a ward inside another hospital).
 */
const KINDS: Record<string, { level: Level; label: string | null }> = {
  "Primary Health Centre": { level: "primary", label: "Primary Health Centre" },
  "Urban Health Centre": { level: "primary", label: "Urban Health Centre" },
  "Urban Health Posts": { level: "primary", label: "Urban Health Post" },
  "Community Health Center": { level: "chc", label: "Community Health Centre" },
  "Sub-District Hospital": { level: "hospital", label: "Sub-District Hospital" },
  "District Hospital": { level: "hospital", label: "District Hospital" },
  "Civil Hospital/General Hospital": { level: "hospital", label: "Civil Hospital" },
  "Women Hospital": { level: "hospital", label: "Women Hospital" },
  "Referral Hospital": { level: "hospital", label: "Referral Hospital" },
  Dispensaries: { level: "dispensary", label: "Dispensary" },
  "Ayush Dispensaries": { level: "dispensary", label: "Ayush Dispensary" },
  "M&CW Center": { level: "dispensary", label: "Mother and Child Welfare Centre" },
  "Maternity Home": { level: "dispensary", label: "Maternity Home" },
  // These include private hospitals, so the type alone does not say who runs it.
  "Medical Colleges Hospital": { level: "named", label: null },
  "<100 Bedded Hospital": { level: "named", label: null },
  "100-500 Bedded Hospital": { level: "named", label: null },
  ">500 Bedded Hospital": { level: "named", label: null },
  Others: { level: "named", label: null },
};

const EMPTY = /^(na|n\/a|nil|null|none|no|not available|\\?n|[0\s.,*\\-]*)$/i;

function clean(raw: unknown): string {
  const value = String(raw ?? "")
    .replace(/\\N/g, " ")
    .replace(/&#0*39;?/g, "'")
    .replace(/&amp;?/g, "&")
    .replace(/&(#\d+|quot|lt|gt|nbsp);?|"/g, " ")
    .replace(/[\\*]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/^[\s,.;:-]+|[\s,;:-]+$/g, "");
  return EMPTY.test(value) ? "" : value;
}

const ACRONYMS =
  /^([abnu]?phc|spuhc|u?chc|th|hwc|uhc|uhp|dhh?|sdh|rh|gh|esic?|cghs|mch|mcw|aiims|bnmc|vvmc|nh|dgd|mcd|ndmc|i{1,3}|iv|vi{0,3}|ix)$/i;

/** "CHC KUNDA" and "chc kunda" become "CHC Kunda"; mixed case is left alone. */
export function tidyCase(value: string): string {
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) return value;
  return value
    .toLowerCase()
    .replace(/[a-z0-9]+/g, (word) =>
      ACRONYMS.test(word)
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    );
}

/** "Malar Hpl" and "Meera NH" mean Hospital and Nursing Home. */
function expandShortForms(name: string): string {
  return name
    .replace(/([a-z])([AN]?[PC]HC)\b/g, "$1 $2")
    .replace(/\b([pc]hc)([a-z]{4,})/gi, "$1 $2")
    .replace(/\bhpl\b\.?/gi, "Hospital")
    .replace(/\bn[/.]?h\b\.?(?!\s*-?\d)/gi, "Nursing Home");
}

const HAS_KIND =
  /\b(hosp\w*|health|cent(er|re)|clinic|dispensary|nursing|medical|colleges?|institute|maternity|sanatorium|[abnu]?phc|[abu]?chc|s?p?uhc|uhp|hwc|dhh?|sdh|rh|gh|th|mch|mcw)\b/i;
// "Notional" rows are bookkeeping entries for a unit inside another facility.
const NOT_REAL = /\b(notional|delete\w*|be delet\w*|duplicate|dummy|testing|not (in use|functional|working)|closed)\b/i;
const SUB_CENTRE = /\b(sub ?-? ?(health )?cent(er|re)s?|hsc|s\.?h\.?c)\b/i;
const PART_OF_HOSPITAL = /\b(post ?partum|pp ?unit|ppu|ppc)\b/i;

const FACILITY_WORDS = new Set(
  `phc aphc bphc nphc uphc spuhc chc uchc uhc uhp hwc dh dhh sdh rh gh th hq primary community
  additional block urban rural health centre center post hospital hospitals hosp
  government govt goverment gov district distt dist sub subdistrict divisional
  division subdivisional civil general area taluk taluka referral headquarters
  headquarter head quarter quarters state allopathic dispensary ayush women mens
  male female mch mcw maternity home mother child welfare and the of at new
  municipal municipality corporation cghs esi esic medical wellness hwc 24x7`.split(/\s+/),
);

/** The place or person a facility is named after, without words for its kind. */
export function coreName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.']/g, "")
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !FACILITY_WORDS.has(word))
    .join("");
}

/** Makes different spellings of one Indian place name equal. */
export function soundKey(core: string): string {
  return core
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/([bcdgjkpst])h/g, "$1")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/z/g, "j")
    .replace(/(.)\1+/g, "$1")
    .replace(/(.{3,})a$/, "$1");
}

export function levelOf(name: string, type: string | null): Level | "public" | null {
  const text = name.toLowerCase().replace(/[.']/g, "");
  if (/\b(chc|uchc|community health)\b/.test(text)) return "chc";
  if (/\b([abnu]?phc|s?p?uhc|uhp|hwc|(primary|urban) health|health (post|cent(er|re)))\b/.test(text)) {
    return "primary";
  }
  if (/\b(dispensary|mcw|maternity (home|cent(er|re)))\b/.test(text)) return "dispensary";
  if (
    /\b(dhh?|sdh|(district|civil|referral|rural|taluka?|area|divisional|general) hospital)\b/.test(text) ||
    /\b(govt|government)\b.*\bhospital\b/.test(text)
  ) {
    return "hospital";
  }
  if (type === "COMMUNITY_HEALTH_CENTER") return "chc";
  return type === "GOVERNMENT" ? "public" : null;
}

export const key = (value: string): string =>
  value.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");

const STATE_NAMES: Record<string, string> = {
  telengana: "Telangana",
  orissa: "Odisha",
  pondicherry: "Puducherry",
  jammuandkashmir: "Jammu and Kashmir",
  uttaranchal: "Uttarakhand",
  chattisgarh: "Chhattisgarh",
  andamanandnicobarislands: "Andaman and Nicobar Islands",
  dadraandnagarhaveli: "Dadra & Nagar Haveli and Daman & Diu",
  damananddiu: "Dadra & Nagar Haveli and Daman & Diu",
};

export function stateName(raw: unknown): string | null {
  const value = clean(raw);
  return findStateMeta(STATE_NAMES[key(value)] ?? value)?.nameEn ?? null;
}

export function districtName(
  raw: unknown,
  state: string,
  known: ReadonlyMap<string, string>,
): string {
  const value = clean(raw).replace(/\s+(district|distt?\.?)$/i, "").trim();
  if (!value) return state;
  // "West" in Tripura and "South-West" in Delhi need the state to make sense.
  const isDirection = /^(north|south|east|west|central|new)([ -]?(east|west))?$/i.test(value);
  const full = isDirection ? `${value.replace(/-/g, " ")} ${state}` : value;
  return (
    known.get(`${state}|${key(full)}`) ??
    known.get(`${state}|${soundKey(key(full))}`) ??
    tidyCase(full)
  );
}

/** Existing spellings of district names, for `districtName`. */
export function districtLookup(
  places: ReadonlyArray<{ state: string; district: string }>,
): Map<string, string> {
  const uses = new Map<string, number>();
  for (const { state, district } of places) {
    uses.set(`${state}|${district}`, (uses.get(`${state}|${district}`) ?? 0) + 1);
  }
  const out = new Map<string, string>();
  // Most used spelling last, so it wins.
  for (const [id] of [...uses].sort((a, b) => a[1] - b[1])) {
    const [state = "", district = ""] = id.split("|");
    out.set(`${state}|${soundKey(key(district))}`, district);
    out.set(`${state}|${key(district)}`, district);
  }
  return out;
}

function readAddress(rec: NinRecord, city: string, district: string): string {
  const parts: string[] = [];
  for (const raw of [rec.address, rec.street, rec.landmark, rec.locality]) {
    const part = clean(raw);
    if (!part || /^(urban|rural)$/i.test(part)) continue;
    const isRepeat = parts.some((p) => key(p).includes(key(part)));
    if (!isRepeat) parts.push(tidyCase(part));
  }
  const area = city === district ? district : `${city}, ${district}`;
  return [...parts, area].join(", ").slice(0, 300);
}

function readCoords(rec: NinRecord): { lat: number; lng: number } | null {
  const lat = Number.parseFloat(String(rec.latitude ?? ""));
  const lng = Number.parseFloat(String(rec.longitude ?? ""));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (isValidIndiaCoords(lat, lng)) return { lat, lng };
  // Some rows have the two numbers the wrong way round.
  return isValidIndiaCoords(lng, lat) ? { lat: lng, lng: lat } : null;
}

const pointKey = ({ lat, lng }: { lat: number; lng: number }) =>
  `${Number(lat.toFixed(6))},${Number(lng.toFixed(6))}`;

const decimals = (raw: unknown) => (String(raw ?? "").split(".")[1] ?? "").length;

const MIN_ROWS_FOR_CENTRE = 5;
const KM_AROUND_DISTRICT = 80;
const KM_AROUND_TALUKA = 20;
const KM_AROUND_PINCODE = 25;

interface Area {
  lat: number;
  lng: number;
  /** Points further away than this from the middle belong to some other place. */
  limit: number;
}

/** The middle of each area, from all rows in it, including sub centres. */
function findAreas(
  records: ReadonlyArray<NinRecord>,
  coordsOf: (rec: NinRecord) => { lat: number; lng: number } | null,
  idOf: (rec: NinRecord) => string | null,
  minLimit: number,
  spreadFactor: number,
): Map<string, Area> {
  const points = new Map<string, Array<{ lat: number; lng: number }>>();
  for (const rec of records) {
    const coords = coordsOf(rec);
    const id = idOf(rec);
    if (!coords || !id) continue;
    const list = points.get(id);
    if (list) list.push(coords);
    else points.set(id, [coords]);
  }
  const out = new Map<string, Area>();
  for (const [id, list] of points) {
    if (list.length < MIN_ROWS_FOR_CENTRE) continue;
    const lat = median(list.map((p) => p.lat));
    const lng = median(list.map((p) => p.lng));
    const spread = median(list.map((p) => haversineKm(p.lat, p.lng, lat, lng)));
    out.set(id, { lat, lng, limit: Math.max(minLimit, spread * spreadFactor) });
  }
  return out;
}

const districtId = (rec: NinRecord) =>
  `${clean(rec.state_name)}|${clean(rec.district_name)}`;
const talukaId = (rec: NinRecord) =>
  clean(rec.taluka_name) ? `${districtId(rec)}|${clean(rec.taluka_name)}` : null;

/** Points map services return for a whole city, such as the middle of Patna. */
const CITY_POINTS = INDIA_STATES_AND_UTS.flatMap((state) => state.districts);
const isCityPoint = ({ lat, lng }: { lat: number; lng: number }) =>
  CITY_POINTS.some(
    (city) => Math.abs(city.lat - lat) < 0.0005 && Math.abs(city.lng - lng) < 0.0005,
  );

export interface MappedPlace {
  state: string;
  district: string;
  /** Empty when the map does not say. */
  pincode?: string;
  latitude: number;
  longitude: number;
}

const NEIGHBOURS = 5;
const NEIGHBOURS_THAT_MUST_AGREE = 4;
const KM_FROM_BORDER = 8;
const NEIGHBOUR_CELL_DEG = 0.1;

const districtKey = (state: string, district: string) =>
  `${state}|${soundKey(key(district))}`;

/**
 * Tells whether a point lies in another district than it should, going by the
 * mapped hospitals around it: the list puts much of Vaishali in Patna. A
 * district the list does not know was split off later, so it proves nothing.
 */
function districtChecker(
  places: ReadonlyArray<MappedPlace>,
  listed: ReadonlySet<string>,
): (point: { lat: number; lng: number }, own: string) => boolean {
  const cells = new Map<string, Array<MappedPlace & { id: string }>>();
  const cellOf = (value: number) => Math.floor(value / NEIGHBOUR_CELL_DEG);
  for (const place of places) {
    if (place.district === place.state) continue;
    const cell = `${cellOf(place.latitude)},${cellOf(place.longitude)}`;
    const item = { ...place, id: districtKey(place.state, place.district) };
    const list = cells.get(cell);
    if (list) list.push(item);
    else cells.set(cell, [item]);
  }
  return ({ lat, lng }, own) => {
    const near: Array<{ id: string; km: number }> = [];
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        for (const place of cells.get(`${cellOf(lat) + i},${cellOf(lng) + j}`) ?? []) {
          const km = haversineKm(lat, lng, place.latitude, place.longitude);
          if (place.id === own && km <= KM_FROM_BORDER) return false;
          near.push({ id: place.id, km });
        }
      }
    }
    const closest = near.sort((a, b) => a.km - b.km).slice(0, NEIGHBOURS);
    const votes = new Map<string, number>();
    for (const { id } of closest) votes.set(id, (votes.get(id) ?? 0) + 1);
    return [...votes].some(
      ([id, count]) =>
        count >= NEIGHBOURS_THAT_MUST_AGREE && id !== own && listed.has(id),
    );
  };
}

export interface NinRow extends NormalizedRow {
  level: Level;
}

const KM_NEAR_CENTRE = 12;
const MIN_POINTS_NEAR_NEW_CENTRE = 5;

/**
 * Keeps only the corrections with strong support: several points at the new
 * centre, none at the old one, and no mapped hospital that says otherwise.
 * Checked against mapped PIN codes, 9 in 10 of these are improvements even
 * before the last rule removes the known bad ones.
 */
function keepSureOverrides(
  overrides: ReadonlyMap<string, PincodeCentroid>,
  points: ReadonlyArray<OsmHospital>,
  base: PincodeCentroids,
  mapped: ReadonlyArray<MappedPlace>,
): Map<string, PincodeCentroid> {
  const support = new Map<string, { new: number; old: number }>();
  for (const { element } of points) {
    const pincode = element.tags?.["addr:postcode"] ?? "";
    const next = overrides.get(pincode);
    const old = base.get(pincode);
    if (!next || !old || element.lat === undefined || element.lon === undefined) continue;
    const count = support.get(pincode) ?? { new: 0, old: 0 };
    const kmTo = (c: PincodeCentroid) => haversineKm(element.lat!, element.lon!, c.lat, c.lng);
    if (kmTo(next) <= KM_NEAR_CENTRE) count.new += 1;
    if (kmTo(old) <= KM_NEAR_CENTRE) count.old += 1;
    support.set(pincode, count);
  }
  const onMap = new Map<string, MappedPlace[]>();
  for (const place of mapped) {
    if (!place.pincode || !overrides.has(place.pincode)) continue;
    onMap.set(place.pincode, [...(onMap.get(place.pincode) ?? []), place]);
  }
  return new Map(
    [...overrides].filter(([pincode, next]) => {
      const count = support.get(pincode);
      if (!count || count.new < MIN_POINTS_NEAR_NEW_CENTRE || count.old > 0) return false;
      const places = onMap.get(pincode);
      if (!places) return true;
      const typicalKm = (c: PincodeCentroid) =>
        median(places.map((p) => haversineKm(p.latitude, p.longitude, c.lat, c.lng)));
      return typicalKm(next) < typicalKm(base.get(pincode)!);
    }),
  );
}

export interface NinResult {
  rows: NinRow[];
  /** PIN codes whose centre is wrong in the India Post data, and a better one. */
  pincodeOverrides: Map<string, PincodeCentroid>;
  skipped: Record<string, number>;
}

/**
 * Turns the list into hospital rows. A row is left out when it is not a place
 * to get treated, or when neither its point nor its PIN code can be trusted.
 */
export function transformNinRecords(
  records: ReadonlyArray<NinRecord>,
  basePincodes: PincodeCentroids,
  knownDistricts: ReadonlyMap<string, string>,
  mapped: ReadonlyArray<MappedPlace> = [],
): NinResult {
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };

  const ownDistrict = (rec: NinRecord) => {
    const state = stateName(rec.state_name);
    return state && clean(rec.district_name)
      ? districtKey(state, districtName(rec.district_name, state, knownDistricts))
      : "";
  };
  const listed = new Set(records.map(ownDistrict));
  const isElsewhere = districtChecker(mapped, listed);
  const trusted = new Map<NinRecord, { lat: number; lng: number } | null>();
  for (const rec of records) {
    const coords = readCoords(rec);
    const own = ownDistrict(rec);
    const isWrong = !coords || isCityPoint(coords) || (own && isElsewhere(coords, own));
    trusted.set(rec, isWrong ? null : coords);
  }
  const trustedCoords = (rec: NinRecord) => trusted.get(rec) ?? null;

  const districts = findAreas(records, trustedCoords, districtId, KM_AROUND_DISTRICT, 4);
  const talukas = findAreas(records, trustedCoords, talukaId, KM_AROUND_TALUKA, 3);

  const coordsOf = (rec: NinRecord) => {
    const coords = trustedCoords(rec);
    if (!coords) return null;
    const areas = [districts.get(districtId(rec)), talukas.get(talukaId(rec) ?? "")];
    const isOutside = areas.some(
      (area) => area && haversineKm(coords.lat, coords.lng, area.lat, area.lng) > area.limit,
    );
    return isOutside ? null : coords;
  };

  // Sub centres are not shown, but their points say where a PIN code really is.
  const distinct = new Map<string, OsmHospital>();
  for (const rec of records) {
    const coords = coordsOf(rec);
    const pincode = clean(rec.pincode);
    if (!coords || !talukas.has(talukaId(rec) ?? "")) continue;
    distinct.set(`${pincode}|${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`, {
      element: {
        type: "node",
        id: 0,
        lat: coords.lat,
        lon: coords.lng,
        tags: { "addr:postcode": pincode },
      },
      state: "",
      district: null,
    });
  }
  const points = [...distinct.values()];
  const pincodeOverrides = keepSureOverrides(
    findPincodeOverrides(points, basePincodes),
    points,
    basePincodes,
    mapped,
  );
  const pincodes = new Map([...basePincodes, ...pincodeOverrides]);

  const wanted = records.flatMap((rec) => {
    const kind = KINDS[String(rec.facility_type ?? "").trim()];
    const rawName = expandShortForms(clean(rec.health_facility_name));
    const state = stateName(rec.state_name);
    if (!kind) return skip(`TYPE_${clean(rec.facility_type) || "EMPTY"}`), [];
    if (!state) return skip("UNKNOWN_STATE"), [];
    if (rawName.length < 3 || !/[a-z]{2}/i.test(rawName) || NOT_REAL.test(rawName)) {
      return skip("NO_REAL_NAME"), [];
    }
    if (SUB_CENTRE.test(rawName) || PART_OF_HOSPITAL.test(rawName)) {
      return skip("SUB_CENTRE_OR_WARD"), [];
    }
    if (isNotAHospital(rawName)) return skip("NOT_A_HOSPITAL"), [];
    if (!HAS_KIND.test(rawName) && !kind.label) return skip("KIND_UNKNOWN"), [];

    let coords = coordsOf(rec);
    const pincode = clean(rec.pincode).replace(/\s+/g, "");
    const centre = pincodes.get(pincode);
    if (coords && centre && !talukas.has(talukaId(rec) ?? "")) {
      // Only the PIN code can confirm this point.
      const km = haversineKm(coords.lat, coords.lng, centre.lat, centre.lng);
      if (km > KM_AROUND_PINCODE) coords = null;
    }
    // In the shape the other government list uses, to share its location rules.
    const located = {
      hospital_name: rawName,
      _pincode: pincode,
      state,
      _location_coordinates: coords ? `${coords.lat},${coords.lng}` : "",
    };
    return [{ rec, kind, rawName, state, coords, pincode, located }];
  });

  const placeholders = new Set(findPlaceholderPoints(wanted.map((item) => item.located)));
  // Two centres in different places cannot share one exact point.
  const namesAtPoint = new Map<string, string>();
  for (const { coords, rawName, kind } of wanted) {
    if (!coords || kind.level === "named") continue;
    const point = pointKey(coords);
    const core = soundKey(coreName(rawName));
    const other = namesAtPoint.get(point);
    if (other === undefined) namesAtPoint.set(point, core);
    else if (other !== core) placeholders.add(point);
  }
  const phoneOwners = new Map<string, Set<string>>();
  for (const { rec, rawName, state } of wanted) {
    const phones = parseIndianPhones(state, clean(rec.landline_number));
    for (const phone of phones?.split(", ") ?? []) {
      const owners = phoneOwners.get(phone) ?? new Set();
      phoneOwners.set(phone, owners.add(soundKey(coreName(rawName))));
    }
  }

  const seen = new Set<string>();
  const rows: NinRow[] = [];
  // Of several entries for one place, the one with a usable point is kept.
  wanted.sort((a, b) => Number(!a.coords) - Number(!b.coords));
  for (const { rec, kind, rawName, state, coords, pincode, located } of wanted) {
    let position: { lat: number; lng: number };
    let approximate: boolean;
    let shownPincode = "";
    if (isValidIndianPincode(pincode)) {
      const location = resolveLocation(located, pincodes, placeholders);
      if (!location.ok) {
        skip("NO_LOCATION");
        continue;
      }
      position = location.coords;
      approximate = location.basis !== "source";
      if (locateByPincode(pincodes, pincode, state).ok) shownPincode = pincode;
    } else if (coords && !placeholders.has(pointKey(coords))) {
      position = coords;
      approximate = false;
    } else {
      skip("NO_LOCATION");
      continue;
    }
    if (!shownPincode) {
      // No PIN code backs the point up, so at least the state must agree.
      const pointState = nearestPincodeState(pincodes, position.lat, position.lng);
      if (pointState && pointState !== normalizeStateName(state)) {
        skip("NO_LOCATION");
        continue;
      }
    }
    // Two decimals are only good to about a kilometre.
    if (Math.min(decimals(rec.latitude), decimals(rec.longitude)) < 3) approximate = true;

    const district = districtName(rec.district_name, state, knownDistricts);
    const taluka = clean(rec.taluka_name)
      .replace(/\s*\((urban|rural|pt|ct)\)/gi, "")
      .replace(/\s+(mandal|taluka?|tehsil)$/i, "");
    const city = state === "Delhi" ? "New Delhi" : taluka ? tidyCase(taluka) : district;
    const base = tidyCase(rawName);
    const name = HAS_KIND.test(base) ? base : `${base} ${kind.label}`;

    const dedupeKey = [kind.level, soundKey(coreName(name)) || key(name), key(district), shownPincode || key(city)].join("|");
    if (seen.has(dedupeKey)) {
      skip("DUPLICATE");
      continue;
    }

    const hash = createHash("sha256")
      .update([clean(rec.facility_type), key(rawName), state, key(district), pincode, key(city)].join("|"))
      .digest("hex");
    if (seen.has(hash)) {
      skip("DUPLICATE");
      continue;
    }
    seen.add(dedupeKey).add(hash);
    const phones = (parseIndianPhones(state, clean(rec.landline_number))?.split(", ") ?? [])
      // One number on several facilities is an office or a filler value.
      .filter((phone) => phoneOwners.get(phone)?.size === 1);
    const isPublic = kind.level !== "named";
    const facilityType: FacilityType | null =
      kind.level === "chc"
        ? "COMMUNITY_HEALTH_CENTER"
        : mapFacilityType(isPublic ? "GOVERNMENT" : "", "", name);
    const address = readAddress(rec, city, district);

    rows.push({
      level: kind.level,
      id: `fac_nin_${hash.slice(0, 20)}`,
      slug: `${slugify(name, 45)}-${slugify(district, 20)}-n${hash.slice(0, 8)}`,
      hfrId: null,
      name,
      nameHi: name,
      facilityType,
      addressEn: address,
      addressHi: address,
      city,
      district,
      state,
      pincode: shownPincode,
      latitude: Number(position.lat.toFixed(6)),
      longitude: Number(position.lng.toFixed(6)),
      locationApproximate: approximate,
      phone: phones.length > 0 ? phones.join(", ") : null,
      emergencyPhone: null,
      website: null,
      hasEmergency: false,
      hasIcu: false,
      hasBloodBank: false,
      hasDelivery: false,
      hasPediatrics: false,
      hasDialysis: false,
      is24x7: false,
      ayushmanEmpaneled: false,
      totalBeds: 0,
      schemes: [],
      specialties: [],
      sourceRecordId: clean(rec.srno) || null,
    });
  }
  return { rows, pincodeOverrides, skipped };
}

export interface ExistingPlace {
  id: string;
  name: string;
  facilityType: string | null;
  city: string;
  district: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  locationApproximate: boolean;
}

export interface NinMatches {
  /** Existing hospital id -> the row that describes the same hospital. */
  same: Map<string, NinRow>;
  /** Very likely on the site already under another name, so not added. */
  covered: NinRow[];
  added: NinRow[];
}

const KM_SAME_BUILDING = 0.4;
const KM_SAME_NAME = 3;
const KM_SAME_NAME_APPROXIMATE = 15;
const KM_SAME_PINCODE = 30;
const CELL_DEG = 0.15;

function levelsFit(a: Level, b: Level | "public" | null): boolean {
  if (b === null) return false;
  if (a === b || b === "public") return true;
  const big = (level: string) => level === "chc" || level === "hospital";
  return big(a) && big(b);
}

/** "Sugam Hospital, Rasipuram" and "Sugam Hospital" in Rasipuram. */
function isSameNameWithPlace(row: NinRow, a: string, b: string): boolean {
  const [short = "", long = ""] = a.length < b.length ? [a, b] : [b, a];
  if (short.length < 4 || !long.startsWith(short)) return false;
  const rest = long.slice(short.length);
  return rest.length >= 4 && key(`${row.addressEn}${row.district}`).includes(rest);
}

/** Splits the rows into ones the site already has and ones that are new. */
export function matchPlaces(
  existing: ReadonlyArray<ExistingPlace>,
  rows: ReadonlyArray<NinRow>,
): NinMatches {
  const cells = new Map<string, Array<ReturnType<typeof describe>>>();
  function describe(place: ExistingPlace) {
    return {
      place,
      level: levelOf(place.name, place.facilityType),
      core: soundKey(coreName(place.name)),
      full: nameKey(place.name),
    };
  }
  const cellOf = (value: number) => Math.floor(value / CELL_DEG);
  for (const place of existing) {
    const id = `${cellOf(place.latitude)},${cellOf(place.longitude)}`;
    const list = cells.get(id);
    if (list) list.push(describe(place));
    else cells.set(id, [describe(place)]);
  }

  const same = new Map<string, NinRow>();
  const covered: NinRow[] = [];
  const added: NinRow[] = [];
  // Precisely located rows first: their matches are the most certain.
  const ordered = [...rows].sort(
    (a, b) => Number(a.locationApproximate) - Number(b.locationApproximate),
  );
  for (const row of ordered) {
    const core = soundKey(coreName(row.name));
    const full = nameKey(row.name);
    const candidates: Array<{ place: ExistingPlace; km: number; isApproximate: boolean }> = [];
    let isCovered = false;
    for (let i = -2; i <= 2; i += 1) {
      for (let j = -2; j <= 2; j += 1) {
        const id = `${cellOf(row.latitude) + i},${cellOf(row.longitude) + j}`;
        for (const other of cells.get(id) ?? []) {
          const { place } = other;
          const km = haversineKm(row.latitude, row.longitude, place.latitude, place.longitude);
          if (km > KM_SAME_PINCODE) continue;
          const isApproximate = row.locationApproximate || place.locationApproximate;
          const isSamePincode = row.pincode !== "" && row.pincode === place.pincode;
          const reach = isSamePincode
            ? KM_SAME_PINCODE
            : !isApproximate
              ? KM_SAME_NAME
              : key(row.district) === key(place.district)
                ? KM_SAME_NAME_APPROXIMATE
                : 0;

          let isSame = false;
          if (row.level === "named") {
            isSame =
              (full.length >= 4 && full === other.full && km <= reach) ||
              (!isApproximate && km <= 1 && isSameNameWithPlace(row, full, other.full));
          } else if (levelsFit(row.level, other.level)) {
            isSame = core.length >= 3 && core === other.core && km <= reach;
            if (!isSame && !isApproximate) {
              const isSmall = row.level === "primary" || row.level === "dispensary";
              const limit = row.level === "dispensary" ? 0.1 : KM_SAME_BUILDING;
              // A small centre next to a big public hospital is its own place.
              if (km <= limit && (!isSmall || other.level === row.level)) {
                // "Primary Health Centre" without a place name says nothing else.
                if (other.core === "" && other.level === row.level) isSame = true;
                else isCovered = true;
              }
            }
          }
          if (isSame) candidates.push({ place, km, isApproximate });
        }
      }
    }
    const best = candidates.sort((a, b) => a.km - b.km)[0];
    // With several places of that name around, copying details could mix them up.
    const isSure =
      best !== undefined &&
      ((!best.isApproximate && best.km <= 1) ||
        candidates.every(
          ({ place }) =>
            haversineKm(
              place.latitude,
              place.longitude,
              best.place.latitude,
              best.place.longitude,
            ) <= 1,
        ));
    if (best && isSure && !same.has(best.place.id)) same.set(best.place.id, row);
    else if (best || isCovered) covered.push(row);
    else added.push(row);
  }
  return { same, covered, added };
}
