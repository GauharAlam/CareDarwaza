import { haversineKm } from "@/lib/geo/grid";
import { toSafeHttpUrl } from "@/lib/url-safety";
import { isValidIndiaCoords, isValidIndianPincode, slugify } from "./csv-utils";
import { parseBedCount, type NormalizedRow } from "./datagov-transform";
import { mapFacilityType } from "./facility-type";
import type { OsmHospital } from "./osm-source";
import {
  median,
  nearestPincodeState,
  type PincodeCentroid,
  type PincodeCentroids,
} from "./pincode-centroids";

export interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function clean(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function readPincode(tags: Record<string, string>): string {
  const pincode = clean(tags["addr:postcode"]).replace(/\s+/g, "");
  return isValidIndianPincode(pincode) ? pincode : "";
}

function readPosition(element: OsmElement): { lat: number; lng: number } | null {
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  if (lat === undefined || lng === undefined) return null;
  return isValidIndiaCoords(lat, lng) ? { lat, lng } : null;
}

/**
 * Mappers write numbers in many ways, and spreadsheets mangle some of them
 * ("1.13E+42"). Returns up to three numbers that can be dialled from any phone
 * in India, or null. Local numbers without an area code are dropped, except in
 * Delhi, where every eight-digit number has the code 011.
 */
export function parseIndianPhones(
  state: string,
  ...fields: ReadonlyArray<string | undefined>
): string | null {
  const out = new Map<string, string>();
  for (const part of fields.flatMap((field) => (field ?? "").split(/[;,/|]/))) {
    if (/[a-z]/i.test(part)) continue;
    const all = part.replace(/[^0-9]/g, "");
    if (/^0*18[06]0[0-9]{6,7}$/.test(all)) {
      const tollFree = all.replace(/^0+/, "");
      out.set(tollFree, tollFree);
      continue;
    }
    let digits = all.replace(/^0+/, "");
    if (digits.length > 10 && digits.startsWith("91")) {
      digits = digits.slice(2).replace(/^0+/, "");
    }
    if (state === "Delhi" && /^[2-7][0-9]{7}$/.test(digits)) digits = `11${digits}`;
    if (!/^[1-9][0-9]{9}$/.test(digits) || /^(.)\1+$/.test(digits)) continue;
    const label =
      state === "Delhi" && /^11[2-7]/.test(digits)
        ? `011-${digits.slice(2)}`
        : // With +91, area codes and mobile numbers both work as they are.
          `+91 ${digits}`;
    if (!out.has(digits)) out.set(digits, label);
  }
  return out.size > 0 ? [...out.values()].slice(0, 3).join(", ") : null;
}

const FOR_ANIMALS =
  /\b(vet|vets|vet[aeiy]\w*r\w*|vetn\w*|vetian\w*|pashu|animals?|cattle|pets?|birds?|gau ?shala)\b|पशु/i;
const OTHER_PLACE =
  /\b(schools?|hostel|hotel|office|infotech|temple|shop|stores?|medicals|medicos?|medical (hall|chamber)|doctors? chambers?|pharma\w*|chemists?|opticals?|agenc\w+|bank|diagnostics?|patholog\w*|labs?|laborator\w+|scans?|scanning|imaging|x-?ray)\b/i;
const CARE_PLACE =
  /\b(hospitals?|clinics?|nursing home|medical college|maternity|health cent(er|re)|healthcare|sanatorium)\b/i;

const DENTAL = /\b(dental|dentists?|orthodont\w*)\b/i;
const DENTAL_HOSPITAL = /\b(hospitals?|colleges?|institutes?|multi ?-?speciality)\b/i;

/**
 * Mapped as a hospital by mistake: animal hospitals, shops, schools, labs and
 * dental clinics, which cannot help someone looking for a hospital.
 */
export function isNotAHospital(name: string): boolean {
  return (
    FOR_ANIMALS.test(name) ||
    (OTHER_PLACE.test(name) && !CARE_PLACE.test(name)) ||
    (DENTAL.test(name) && !DENTAL_HOSPITAL.test(name))
  );
}

const MIN_HOSPITALS_FOR_PINCODE = 3;
const MAX_KM_WITHIN_PINCODE = 15;
const MIN_KM_TO_OVERRIDE = 20;

/**
 * Some PIN code centres in the India Post data are off by 50 km or more
 * (Chennai's 600026). When several mapped hospitals with that PIN code stand
 * close together somewhere else, their middle is the better centre.
 */
export function findPincodeOverrides(
  hospitals: ReadonlyArray<OsmHospital>,
  pincodes: PincodeCentroids,
): Map<string, PincodeCentroid> {
  const byPincode = new Map<string, Array<{ lat: number; lng: number }>>();
  for (const { element } of hospitals) {
    const pincode = readPincode(element.tags ?? {});
    const position = readPosition(element);
    if (!pincode || !position) continue;
    byPincode.set(pincode, [...(byPincode.get(pincode) ?? []), position]);
  }
  const out = new Map<string, PincodeCentroid>();
  for (const [pincode, points] of byPincode) {
    const centroid = pincodes.get(pincode);
    if (!centroid || points.length < MIN_HOSPITALS_FOR_PINCODE) continue;
    const lat = Number(median(points.map((p) => p.lat)).toFixed(4));
    const lng = Number(median(points.map((p) => p.lng)).toFixed(4));
    const spread = median(points.map((p) => haversineKm(p.lat, p.lng, lat, lng)));
    if (
      spread <= MAX_KM_WITHIN_PINCODE &&
      haversineKm(centroid.lat, centroid.lng, lat, lng) >= MIN_KM_TO_OVERRIDE
    ) {
      out.set(pincode, { ...centroid, lat, lng });
    }
  }
  return out;
}

const MAX_KM_FROM_PINCODE = 50;
const MIN_KM_FOR_WRONG_STATE = 10;

/**
 * Turns one OpenStreetMap hospital into a facility row, or null when it is not
 * a hospital or its address and its position contradict each other.
 */
export function transformOsmHospital(
  { element, state, district }: OsmHospital,
  pincodes: PincodeCentroids,
): NormalizedRow | null {
  const tags = element.tags ?? {};
  const name = clean(tags["name:en"]) || clean(tags.name);
  const position = readPosition(element);
  if (!name || !position || isNotAHospital(name)) return null;
  const { lat, lng } = position;

  let pincode = readPincode(tags);
  const area = pincodes.get(pincode);
  if (area) {
    const km = haversineKm(lat, lng, area.lat, area.lng);
    if (km > MAX_KM_FROM_PINCODE) return null;
    const pointState = nearestPincodeState(pincodes, lat, lng);
    if (pointState && pointState !== area.state) {
      if (km > MIN_KM_FOR_WRONG_STATE) return null;
      pincode = "";
    }
  } else {
    // Not a PIN code India Post knows: never show a guess or a typo.
    pincode = "";
  }

  const districtName = district ?? state;
  const city =
    state === "Delhi" ? "New Delhi" : clean(tags["addr:city"]) || districtName;
  const address =
    clean(tags["addr:full"]) ||
    [tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"]]
      .map(clean)
      .filter(Boolean)
      .join(", ") ||
    city;
  const operatorType = clean(tags["operator:type"]).toLowerCase();
  const category = /^(government|public)/.test(operatorType)
    ? "GOVERNMENT"
    : /^private(_individual|_for_profit)?$|^business$/.test(operatorType)
      ? "PRIVATE"
      : /^(religious|ngo|charitable|private_non_profit)$/.test(operatorType)
        ? "CHARITABLE"
        : "";
  const hasEmergency = tags.emergency === "yes";
  const ref = `${element.type}/${element.id}`;

  return {
    id: `fac_osm_${element.type}_${element.id}`,
    slug: `${slugify(name, 40)}-${slugify(districtName, 20)}-${element.type[0]}${element.id}`,
    hfrId: null,
    name,
    nameHi: clean(tags["name:hi"]) || name,
    facilityType: mapFacilityType(category, "", name),
    addressEn: address,
    addressHi: address,
    city,
    district: districtName,
    state,
    pincode,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    locationApproximate: false,
    phone: parseIndianPhones(
      state,
      tags.phone,
      tags["contact:phone"],
      tags.mobile,
      tags["contact:mobile"],
    ),
    emergencyPhone: null,
    website: toSafeHttpUrl(tags.website ?? tags["contact:website"]),
    hasEmergency,
    hasIcu: false,
    hasBloodBank: false,
    hasDelivery: false,
    hasPediatrics: false,
    hasDialysis: false,
    is24x7: hasEmergency && tags.opening_hours === "24/7",
    ayushmanEmpaneled: false,
    totalBeds: parseBedCount(tags.beds),
    schemes: [],
    specialties: [],
    sourceRecordId: ref,
  };
}

const FILLER_WORDS =
  /\b(dr|the|and|pvt|ltd|private|limited|hospitals?|cent(er|re)|clinic|nursing|home|multi|super|specia(l|li)ty|multi ?specia(l|li)ty)\b/g;
/** Too common to identify one hospital, even inside one PIN code. */
const GENERIC_KEYS = new Set([
  "", "govt", "government", "goverment", "general", "civil", "district", "city",
  "primaryhealth", "communityhealth", "health", "phc", "chc", "eye", "dental",
  "maternity", "children", "esi", "esic", "railway", "military", "medical",
  "governmentgeneral", "govtgeneral", "ayurvedic", "governmentayurvedic",
  "governmentayurveda", "governmenthomoeo", "subdistrict", "care", "trauma",
]);

/** The part of a name that tells hospitals apart, for comparing two sources. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[.']/g, "")
    .replace(FILLER_WORDS, " ")
    .replace(/[^a-z0-9]/g, "");
}

const isGeneric = (key: string) => key.length < 4 || GENERIC_KEYS.has(key);

const MAX_KM_BETWEEN_DUPLICATES = 0.5;

/**
 * Large hospitals are often mapped twice, as a point and as a building. Keeps
 * the one with a phone number, or else the first.
 */
export function dropDuplicateRows(
  rows: ReadonlyArray<NormalizedRow>,
): NormalizedRow[] {
  const ordered = [...rows].sort(
    (a, b) => Number(Boolean(b.phone)) - Number(Boolean(a.phone)),
  );
  const kept = new Map<string, NormalizedRow[]>();
  for (const row of ordered) {
    const key = nameKey(row.name) || row.name.toLowerCase();
    const same = kept.get(key) ?? [];
    const isDuplicate = same.some(
      (other) =>
        haversineKm(row.latitude, row.longitude, other.latitude, other.longitude) <=
        MAX_KM_BETWEEN_DUPLICATES,
    );
    if (!isDuplicate) kept.set(key, [...same, row]);
  }
  return [...kept.values()].flat();
}

export interface ExistingFacility {
  id: string;
  name: string;
  pincode: string;
  latitude: number;
  longitude: number;
  locationApproximate: boolean;
}

const MAX_KM_SAME_PLACE = 1;
const MAX_KM_SAME_PINCODE = 30;

/**
 * Finds which OpenStreetMap rows are hospitals the government list already has,
 * so they improve that entry instead of appearing twice. A match needs the same
 * distinctive name and either the same PIN code or practically the same spot.
 * When two mapped hospitals fit equally well, neither is used.
 */
export function matchExisting(
  existing: ReadonlyArray<ExistingFacility>,
  rows: ReadonlyArray<NormalizedRow>,
): Map<string, NormalizedRow> {
  const byKey = new Map<string, NormalizedRow[]>();
  for (const row of rows) {
    const key = nameKey(row.name);
    const same = byKey.get(key);
    if (same) same.push(row);
    else byKey.set(key, [row]);
  }
  const matches = new Map<string, NormalizedRow>();
  const used = new Set<string>();
  for (const facility of existing) {
    const key = nameKey(facility.name);
    const candidates = (byKey.get(key) ?? [])
      .map((row) => ({
        row,
        km: haversineKm(
          row.latitude,
          row.longitude,
          facility.latitude,
          facility.longitude,
        ),
      }))
      .filter(({ row, km }) => {
        if (used.has(row.id)) return false;
        if (!facility.locationApproximate && km <= MAX_KM_SAME_PLACE) return true;
        return (
          !isGeneric(key) &&
          row.pincode !== "" &&
          row.pincode === facility.pincode &&
          km <= MAX_KM_SAME_PINCODE
        );
      })
      .sort((a, b) => a.km - b.km);
    const best = candidates[0];
    if (!best) continue;
    // Being close to an approximate position proves nothing.
    const isSameSpot =
      !facility.locationApproximate && best.km <= MAX_KM_SAME_PLACE;
    const isAmbiguous =
      !isSameSpot &&
      candidates.some(
        ({ row }) =>
          haversineKm(
            row.latitude,
            row.longitude,
            best.row.latitude,
            best.row.longitude,
          ) > MAX_KM_SAME_PLACE,
      );
    if (isAmbiguous) continue;
    matches.set(facility.id, best.row);
    used.add(best.row.id);
  }
  return matches;
}
