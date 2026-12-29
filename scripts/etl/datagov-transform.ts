import { createHash } from "node:crypto";
import type { FacilityType } from "@prisma/client";
import { findStateMeta } from "@/data/states-metadata";
import { haversineKm } from "@/lib/geo/grid";
import { toSafeHttpUrl } from "@/lib/url-safety";
import {
  isValidIndiaCoords,
  isValidIndianPincode,
  slugify,
} from "./csv-utils";
import { mapFacilityType } from "./facility-type";
import {
  locateByPincode,
  nearestPincodeState,
  normalizeStateName,
  type PincodeCentroids,
} from "./pincode-centroids";

export function cleanGovValue(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).trim();
  if (!str || str === "0" || str.toLowerCase() === "na" || str.toLowerCase() === "n/a" || str === "-") {
    return "";
  }
  return str;
}

/** The source contains the two characters "\\n" where a line break was meant. */
function tidyText(value: string): string {
  return value.replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
}

function readPincode(rec: Record<string, unknown>): string {
  return cleanGovValue(rec._pincode ?? rec.pincode).replace(/\s+/g, "");
}

function parseCombinedCoords(raw: unknown): { lat: number; lng: number } | null {
  const str = cleanGovValue(raw);
  if (!str) return null;
  const parts = str.split(",").map((p) => Number.parseFloat(p.trim()));
  if (parts.length < 2) return null;
  const lat = parts[0];
  const lng = parts[1];
  if (lat === undefined || lng === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  if (!isValidIndiaCoords(lat, lng)) return null;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

/** No Indian hospital comes close to this; larger values are data errors. */
const MAX_PLAUSIBLE_BEDS = 5000;

/** Some source rows hold phone numbers in the bed column: treat as unknown. */
export function parseBedCount(raw: unknown): number {
  const value = cleanGovValue(raw);
  if (!/^[0-9]{1,5}$/.test(value)) return 0;
  const beds = Number(value);
  return beds <= MAX_PLAUSIBLE_BEDS ? beds : 0;
}

function splitCleanList(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\\n|[,;|]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "0")
    .slice(0, 20);
}

export interface NormalizedRow {
  id: string;
  slug: string;
  hfrId: string | null;
  name: string;
  nameHi: string;
  facilityType: FacilityType | null;
  addressEn: string;
  addressHi: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  locationApproximate: boolean;
  phone: string | null;
  emergencyPhone: string | null;
  website: string | null;
  hasEmergency: boolean;
  hasIcu: boolean;
  hasBloodBank: boolean;
  hasDelivery: boolean;
  hasPediatrics: boolean;
  hasDialysis: boolean;
  is24x7: boolean;
  ayushmanEmpaneled: boolean;
  totalBeds: number;
  schemes: string[];
  specialties: string[];
  sourceRecordId: string | null;
}

export type TransformResult =
  | { ok: true; row: NormalizedRow }
  | { ok: false; reason: string };

/**
 * A PIN code area is rarely more than a few dozen km across, so coordinates
 * further than this from it belong to some other place.
 */
const MAX_KM_FROM_PINCODE = 50;

/** Closer than this, a point across a state border is just a border town. */
const MIN_KM_FOR_WRONG_STATE = 10;

/**
 * Many source rows carry the default point of a whole city or town instead of
 * their own position: 66 Mumbai hospitals with 35 PIN codes sit on one spot.
 * No real building has this many PIN codes or separate hospitals.
 */
const MIN_PINCODES_ON_PLACEHOLDER = 3;
const MIN_HOSPITALS_ON_PLACEHOLDER = 4;

const pointKey = ({ lat, lng }: { lat: number; lng: number }) => `${lat},${lng}`;

/** Points that are used as a stand-in for a whole city or town, keyed by `pointKey`. */
export function findPlaceholderPoints(
  records: Iterable<Record<string, unknown>>,
): ReadonlySet<string> {
  const byPoint = new Map<string, { pincodes: Set<string>; names: Set<string> }>();
  for (const rec of records) {
    const own = parseCombinedCoords(
      rec._location_coordinates ?? rec.location_coordinates,
    );
    const pincode = readPincode(rec);
    if (!own || !isValidIndianPincode(pincode)) continue;
    const key = pointKey(own);
    const seen = byPoint.get(key) ?? { pincodes: new Set(), names: new Set() };
    seen.pincodes.add(pincode);
    seen.names.add(slugify(cleanGovValue(rec.hospital_name ?? rec.name)));
    byPoint.set(key, seen);
  }
  const out = new Set<string>();
  for (const [key, { pincodes, names }] of byPoint) {
    if (
      pincodes.size >= MIN_PINCODES_ON_PLACEHOLDER ||
      names.size >= MIN_HOSPITALS_ON_PLACEHOLDER
    ) {
      out.add(key);
    }
  }
  return out;
}

const NO_PLACEHOLDERS: ReadonlySet<string> = new Set();

export type RowLocation =
  | {
      ok: true;
      coords: { lat: number; lng: number };
      /**
       * `source`: the row's own coordinates. `corrected`: they are a city
       * placeholder or contradict the row's PIN code and state, so the PIN area
       * is used when known. `pincode`: the row has none, so the PIN area is used.
       */
      basis: "source" | "corrected" | "pincode";
    }
  | { ok: false; reason: string };

export function resolveLocation(
  rec: Record<string, unknown>,
  pincodes: PincodeCentroids,
  placeholders: ReadonlySet<string> = NO_PLACEHOLDERS,
): RowLocation {
  const pincode = readPincode(rec);
  if (!isValidIndianPincode(pincode)) return { ok: false, reason: "INVALID_PINCODE" };

  const own = parseCombinedCoords(
    rec._location_coordinates ?? rec.location_coordinates,
  );
  const area = locateByPincode(pincodes, pincode, cleanGovValue(rec.state));
  if (!own) return area.ok ? { ...area, basis: "pincode" } : area;

  if (placeholders.has(pointKey(own))) {
    return { ok: true, coords: area.ok ? area.coords : own, basis: "corrected" };
  }

  // `area` is only ok when the PIN code and the state agree with each other.
  if (area.ok) {
    const km = haversineKm(own.lat, own.lng, area.coords.lat, area.coords.lng);
    if (km > MAX_KM_FROM_PINCODE) return { ...area, basis: "corrected" };
    if (km > MIN_KM_FOR_WRONG_STATE) {
      const pointState = nearestPincodeState(pincodes, own.lat, own.lng);
      if (pointState && pointState !== normalizeStateName(cleanGovValue(rec.state))) {
        return { ...area, basis: "corrected" };
      }
    }
  }
  return { ok: true, coords: own, basis: "source" };
}

/**
 * Normalizes one data.gov.in hospital row. Rows placed by PIN code are flagged
 * `locationApproximate`, so the app never presents them as a precise position.
 *
 * Process rows with a `source` location first: duplicates are resolved in
 * favour of whichever row is seen first.
 */
export function transformRecord(
  rec: Record<string, unknown>,
  seenKeys: Set<string>,
  seenSlugs: Set<string>,
  pincodes: PincodeCentroids,
  placeholders: ReadonlySet<string> = NO_PLACEHOLDERS,
): TransformResult {
  const name = cleanGovValue(rec.hospital_name ?? rec.name);
  if (!name) return { ok: false, reason: "MISSING_NAME" };

  const located = resolveLocation(rec, pincodes, placeholders);
  if (!located.ok) return { ok: false, reason: located.reason };
  const { coords } = located;

  const pincode = readPincode(rec);
  const rawState = cleanGovValue(rec.state);
  const stateMeta = rawState ? findStateMeta(rawState) : null;
  const state = stateMeta?.nameEn ?? (rawState || "India");
  const district = cleanGovValue(rec.district) || state;
  const city =
    cleanGovValue(rec._town ?? rec.subtown ?? rec._subdistrict) || district;
  const regNo = cleanGovValue(rec.hospital_regis_number);
  const srNo = cleanGovValue(rec._sr_no);
  const hfrId = regNo && regNo.length <= 64 ? `OGD-${regNo}` : null;

  const dedupeKey = hfrId
    ? `hfr:${hfrId.toUpperCase()}`
    : `pin:${pincode}:${slugify(name, 48)}`;
  if (seenKeys.has(dedupeKey)) return { ok: false, reason: "DUPLICATE" };
  seenKeys.add(dedupeKey);

  const hash = createHash("sha256").update(dedupeKey).digest("hex");
  let slug = slugify(`${name}-${pincode}`, 70);
  if (seenSlugs.has(slug)) {
    slug = `${slugify(name, 62)}-${hash.slice(0, 6)}`;
  }
  seenSlugs.add(slug);

  const address =
    tidyText(cleanGovValue(rec._address_original_first_line ?? rec._location)) ||
    `${city}, ${district}, ${state}`;
  const phone =
    cleanGovValue(rec.telephone) ||
    cleanGovValue(rec.mobile_number) ||
    cleanGovValue(rec.helpline) ||
    cleanGovValue(rec._tollfree) ||
    null;
  const emergencyPhone =
    cleanGovValue(rec.emergency_num) ||
    cleanGovValue(rec._ambulance_phone_no) ||
    null;

  const facilitiesText = `${cleanGovValue(rec.facilities)} ${cleanGovValue(rec.miscellaneous_facilities)}`.toLowerCase();
  const specialtiesRaw = cleanGovValue(rec.specialties);
  const specialtiesText = specialtiesRaw.toLowerCase();
  const empanelmentRaw = cleanGovValue(rec.empanelment_or_collaboration_with);
  const empanelmentLower = empanelmentRaw.toLowerCase();
  const emergencyServiceVal = cleanGovValue(rec._emergency_services).toLowerCase();

  const hasEmergency =
    Boolean(emergencyPhone) ||
    emergencyServiceVal === "yes" ||
    emergencyServiceVal.includes("24") ||
    facilitiesText.includes("emergency") ||
    facilitiesText.includes("casualty");
  const hasBloodBank =
    Boolean(cleanGovValue(rec._bloodbank_phone_no)) ||
    facilitiesText.includes("blood");
  const hasIcu = facilitiesText.includes("icu") || facilitiesText.includes("intensive care");
  const hasDelivery =
    facilitiesText.includes("delivery") ||
    facilitiesText.includes("maternity") ||
    specialtiesText.includes("obstetric") ||
    specialtiesText.includes("gynaec");
  const hasPediatrics =
    specialtiesText.includes("pediatr") ||
    specialtiesText.includes("paediatr") ||
    facilitiesText.includes("nicu") ||
    facilitiesText.includes("picu");
  const hasDialysis =
    facilitiesText.includes("dialysis") || specialtiesText.includes("nephro");
  // Having an emergency number does not mean the hospital is open all night.
  const is24x7 = emergencyServiceVal.includes("24");
  const ayushmanEmpaneled =
    empanelmentLower.includes("pmjay") ||
    empanelmentLower.includes("ayushman") ||
    empanelmentLower.includes("rsby");

  return {
    ok: true,
    row: {
      id: `fac_ogd_${hash.slice(0, 20)}`,
      slug,
      hfrId,
      // The id and slug above use the raw name so existing links keep working.
      name: tidyText(name),
      nameHi: tidyText(name),
      facilityType: mapFacilityType(
        cleanGovValue(rec.hospital_category),
        cleanGovValue(rec._hospital_care_type),
        name,
      ),
      addressEn: address,
      addressHi: address,
      city,
      district,
      state,
      pincode,
      latitude: coords.lat,
      longitude: coords.lng,
      locationApproximate: located.basis !== "source",
      phone,
      emergencyPhone,
      website: toSafeHttpUrl(tidyText(cleanGovValue(rec.website))),
      hasEmergency,
      hasIcu,
      hasBloodBank,
      hasDelivery,
      hasPediatrics,
      hasDialysis,
      is24x7,
      ayushmanEmpaneled,
      totalBeds: parseBedCount(rec._total_num_beds),
      schemes: splitCleanList(empanelmentRaw),
      specialties: splitCleanList(specialtiesRaw),
      sourceRecordId: srNo || null,
    },
  };
}
