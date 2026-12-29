import { toSafeHttpUrl } from "@/lib/url-safety";
import { haversineKm } from "@/lib/geo/grid";
import { isValidIndiaCoords, slugify } from "./csv-utils";
import { parseBedCount, type NormalizedRow } from "./datagov-transform";
import { mapFacilityType } from "./facility-type";
import { locateByPincode, type PincodeCentroids } from "./pincode-centroids";

export interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const DELHI_DISTRICTS = [
  "Central Delhi",
  "East Delhi",
  "New Delhi",
  "North Delhi",
  "North East Delhi",
  "North West Delhi",
  "Shahdara",
  "South Delhi",
  "South East Delhi",
  "South West Delhi",
  "West Delhi",
] as const;

/** "south west", "SOUTH EAST DELHI" and similar; "Delhi" when it is not clear. */
export function normalizeDelhiDistrict(raw: string | undefined): string {
  const key = (raw ?? "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
  return (
    DELHI_DISTRICTS.find((name) => {
      const known = name.toLowerCase();
      return key === known || `${key} delhi` === known;
    }) ?? "Delhi"
  );
}

/**
 * Mappers write Delhi numbers in many ways, often without the area code and
 * sometimes mangled by a spreadsheet ("1.13E+42"). Returns up to three numbers
 * that can be dialled from any phone, or null.
 */
export function parseDelhiPhones(
  ...fields: ReadonlyArray<string | undefined>
): string | null {
  const out = new Set<string>();
  for (const part of fields.flatMap((field) => (field ?? "").split(/[;,/|]/))) {
    if (/[a-z]/i.test(part)) continue;
    let digits = part.replace(/[^0-9]/g, "").replace(/^0+/, "");
    if (/^1800[0-9]{6,7}$/.test(digits)) {
      out.add(digits);
      continue;
    }
    if (digits.length > 10 && digits.startsWith("91")) {
      digits = digits.slice(2).replace(/^0+/, "");
    }
    if (/^[2-7][0-9]{7}$/.test(digits)) out.add(`011-${digits}`);
    else if (/^11[2-7][0-9]{7}$/.test(digits)) out.add(`011-${digits.slice(2)}`);
    else if (/^[6-9][0-9]{9}$/.test(digits)) out.add(`+91 ${digits}`);
  }
  return out.size > 0 ? [...out].slice(0, 3).join(", ") : null;
}

const NOT_FOR_PEOPLE = /\b(veterinary|animals?|pets?|birds?)\b/i;

function clean(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

/** Turns one OpenStreetMap hospital inside Delhi into a facility row. */
export function transformOsmElement(
  element: OsmElement,
  pincodes: PincodeCentroids,
): NormalizedRow | null {
  const tags = element.tags ?? {};
  const name = clean(tags["name:en"]) || clean(tags.name);
  const lat = element.lat ?? element.center?.lat;
  const lng = element.lon ?? element.center?.lon;
  if (!name || lat === undefined || lng === undefined) return null;
  if (!isValidIndiaCoords(lat, lng) || NOT_FOR_PEOPLE.test(name)) return null;

  const rawPincode = clean(tags["addr:postcode"]).replace(/\s+/g, "");
  const area = locateByPincode(pincodes, rawPincode, "Delhi");
  // The address is in Noida or Faridabad but the point is in Delhi, so the
  // position cannot be trusted. Such entries also included a software company.
  if (!area.ok && area.reason === "PINCODE_STATE_MISMATCH") return null;
  // Left empty when missing or invalid: never fill in a guess.
  const pincode = area.ok ? rawPincode : "";
  const address =
    clean(tags["addr:full"]) ||
    [tags["addr:housenumber"], tags["addr:street"], tags["addr:suburb"]]
      .map(clean)
      .filter(Boolean)
      .join(", ") ||
    "New Delhi";
  const operatorType = clean(tags["operator:type"]).toLowerCase();
  const category =
    operatorType === "government" || operatorType === "public"
      ? "GOVERNMENT"
      : operatorType === "private"
        ? "PRIVATE"
        : "";
  const hasEmergency = tags.emergency === "yes";
  const ref = `${element.type}/${element.id}`;

  return {
    id: `fac_osm_${element.type}_${element.id}`,
    slug: `${slugify(name, 56)}-delhi-${element.type[0]}${element.id}`,
    hfrId: null,
    name,
    nameHi: clean(tags["name:hi"]) || name,
    facilityType: mapFacilityType(category, "", name),
    addressEn: address,
    addressHi: address,
    city: "New Delhi",
    district: normalizeDelhiDistrict(tags["addr:district"]),
    state: "Delhi",
    pincode,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    locationApproximate: false,
    phone: parseDelhiPhones(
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

const MAX_KM_BETWEEN_DUPLICATES = 0.5;

/**
 * Large hospitals are often mapped twice, as a point and as a building. Keeps
 * the one with a phone number, or else the first.
 */
export function dropDuplicateRows(
  rows: ReadonlyArray<NormalizedRow>,
): NormalizedRow[] {
  const key = (row: NormalizedRow) =>
    row.name.toLowerCase().replace(/hospitals?|[^a-z0-9]/g, "") || row.id;
  const ordered = [...rows].sort(
    (a, b) => Number(Boolean(b.phone)) - Number(Boolean(a.phone)),
  );
  const kept = new Map<string, NormalizedRow[]>();
  for (const row of ordered) {
    const same = kept.get(key(row)) ?? [];
    const isDuplicate = same.some(
      (other) =>
        haversineKm(row.latitude, row.longitude, other.latitude, other.longitude) <=
        MAX_KM_BETWEEN_DUPLICATES,
    );
    if (!isDuplicate) kept.set(key(row), [...same, row]);
  }
  return [...kept.values()].flat();
}
