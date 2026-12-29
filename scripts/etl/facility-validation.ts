import {
  canonicalizeHeader,
  isValidIndiaCoords,
  isValidIndianPincode,
  parseCsvLine,
  slugify,
} from "./csv-utils";

// Helper types & validation reusable by unit tests and ETL ingestion
export type FacilityRejectReason =
  | "MISSING_NAME"
  | "INVALID_COORDS"
  | "OUT_OF_INDIA_BOUNDS"
  | "INVALID_PINCODE"
  | "DUPLICATE_IN_FILE";

export interface FacilityValidationSuccess {
  ok: true;
  dedupeKey: string;
  name: string;
  hfrId: string | null;
  pincode: string;
  latitude: number;
  longitude: number;
}

export interface FacilityValidationFailure {
  ok: false;
  reason: FacilityRejectReason;
}

export function validateFacilityRecordForDedupe(
  record: Record<string, string>,
  seenKeys: Set<string>,
): FacilityValidationSuccess | FacilityValidationFailure {
  const name = (record.name ?? "").trim();
  if (!name) {
    return { ok: false, reason: "MISSING_NAME" };
  }

  const lat = Number.parseFloat(record.latitude ?? "");
  const lng = Number.parseFloat(record.longitude ?? "");
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, reason: "INVALID_COORDS" };
  }
  if (!isValidIndiaCoords(lat, lng)) {
    return { ok: false, reason: "OUT_OF_INDIA_BOUNDS" };
  }

  const pincode = (record.pincode ?? "").replace(/\s+/g, "");
  if (!isValidIndianPincode(pincode)) {
    return { ok: false, reason: "INVALID_PINCODE" };
  }

  const hfrId = (record.hfr_id ?? "").trim() || null;
  const dedupeKey = hfrId
    ? `hfr:${hfrId.toUpperCase()}`
    : `pin:${pincode}:${slugify(name, 48)}`;

  if (seenKeys.has(dedupeKey)) {
    return { ok: false, reason: "DUPLICATE_IN_FILE" };
  }
  seenKeys.add(dedupeKey);

  return {
    ok: true,
    dedupeKey,
    name,
    hfrId,
    pincode,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
  };
}

export function parseCsvRecordsFromString(csvText: string): Record<string, string>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  const headerLine = lines[0];
  if (!headerLine) return [];
  const headers = parseCsvLine(headerLine).map(canonicalizeHeader);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const rec: Record<string, string> = {};
    for (let j = 0; j < headers.length; j += 1) {
      const key = headers[j];
      if (!key) continue;
      if (!(key in rec) || rec[key] === "") {
        rec[key] = cols[j] ?? "";
      }
    }
    rows.push(rec);
  }
  return rows;
}
