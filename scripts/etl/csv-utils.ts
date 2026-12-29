import { createReadStream } from "node:fs";
import { isWithinIndiaBounds } from "@/lib/geo/grid";

const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

/**
 * Strips a leading UTF-8 BOM if present.
 */
export function stripBom(input: string): string {
  return input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
}

/**
 * Parses a single RFC-4180 CSV line supporting quoted fields, commas inside
 * quotes, and escaped double quotes ("").
 */
export function parseCsvLine(line: string): string[] {
  const cleaned = stripBom(line);
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i] ?? "";
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current.trim());
      current = "";
    } else if (ch === "\r") {
      continue;
    } else {
      current += ch;
    }
  }

  fields.push(current.trim());
  return fields;
}

/**
 * Normalizes a CSV column header into snake_case ASCII for alias mapping.
 */
export function normalizeHeader(raw: string): string {
  return stripBom(raw)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Maps common data.gov.in / AIKosh / NIN column names to canonical facility keys.
 */
const HEADER_ALIASES: Record<string, string> = {
  nin: "hfr_id",
  nin_id: "hfr_id",
  nin_code: "hfr_id",
  hfr_id: "hfr_id",
  facility_id: "hfr_id",
  hospital_id: "hfr_id",
  sr_no: "source_record_id",
  s_no: "source_record_id",
  record_id: "source_record_id",
  name: "name",
  facility_name: "name",
  hospital_name: "name",
  health_facility_name: "name",
  name_hi: "name_hi",
  hospital_name_hi: "name_hi",
  facility_type: "facility_type",
  hospital_category: "facility_type",
  category: "facility_type",
  ownership: "facility_type",
  address: "address_en",
  address_en: "address_en",
  address_original_first_line: "address_en",
  street_address: "address_en",
  address_hi: "address_hi",
  city: "city",
  town: "city",
  subdistrict: "city",
  district: "district",
  district_name: "district",
  state: "state",
  state_name: "state",
  state_ut: "state",
  pincode: "pincode",
  pin_code: "pincode",
  postal_code: "pincode",
  zip: "pincode",
  lat: "latitude",
  latitude: "latitude",
  location_lat: "latitude",
  lng: "longitude",
  lon: "longitude",
  long: "longitude",
  longitude: "longitude",
  location_lng: "longitude",
  phone: "phone",
  telephone: "phone",
  mobile_number: "phone",
  contact_number: "phone",
  emergency_phone: "emergency_phone",
  emergency_num: "emergency_phone",
  emergency_services: "has_emergency",
  has_emergency: "has_emergency",
  emergency: "has_emergency",
  has_icu: "has_icu",
  icu: "has_icu",
  blood_bank: "has_blood_bank",
  has_blood_bank: "has_blood_bank",
  delivery: "has_delivery",
  has_delivery: "has_delivery",
  maternity: "has_delivery",
  pediatrics: "has_pediatrics",
  has_pediatrics: "has_pediatrics",
  dialysis: "has_dialysis",
  has_dialysis: "has_dialysis",
  is_24x7: "is_24x7",
  open_24x7: "is_24x7",
  ayushman: "ayushman_empaneled",
  ayushman_empaneled: "ayushman_empaneled",
  pmjay: "ayushman_empaneled",
  total_beds: "total_beds",
  total_num_beds: "total_beds",
  beds: "total_beds",
  icu_beds: "icu_beds",
  ventilators: "ventilators",
  specialties: "specialties",
  schemes: "schemes",
  website: "website",
};

export function canonicalizeHeader(raw: string): string {
  const normalized = normalizeHeader(raw);
  return HEADER_ALIASES[normalized] ?? normalized;
}

export function isValidIndiaCoords(lat: number, lng: number): boolean {
  return isWithinIndiaBounds(lat, lng);
}

export function isValidIndianPincode(pincode: string): boolean {
  return PINCODE_REGEX.test(pincode.trim());
}

export function slugify(input: string, maxLength = 72): string {
  const base = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.slice(0, maxLength).replace(/-+$/g, "") || "facility";
}

export function parseBooleanFlag(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return (
    normalized === "true" ||
    normalized === "1" ||
    normalized === "yes" ||
    normalized === "y" ||
    normalized === "available" ||
    normalized === "functional"
  );
}

export function parseNonNegativeInt(value: string | undefined): number {
  if (!value) return 0;
  const cleaned = value.replace(/[^0-9]/g, "");
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function escapeCsvField(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @, TAB, CR)
  const str = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface CsvStreamRecord {
  rowNumber: number;
  record: Record<string, string>;
}

/**
 * Streams RFC-4180 CSV records line-by-line with bounded memory usage.
 * Properly handles UTF-8 BOM, CRLF/LF newlines, quoted commas, escaped quotes,
 * and embedded newlines inside quoted fields.
 */
export async function* streamCsvRecords(
  filePath: string,
): AsyncGenerator<CsvStreamRecord> {
  const MAX_FIELD_LEN = 65_536;
  const MAX_COLUMNS = 256;
  const stream = createReadStream(filePath, { encoding: "utf8" });
  let headers: string[] | null = null;
  let rowNumber = 0;

  let currentField = "";
  let currentRow: string[] = [];
  let inQuotes = false;
  let isFirstChar = true;
  let pendingQuote = false;

  const finalizeRow = (): CsvStreamRecord | null => {
    currentRow.push(currentField.trim());
    currentField = "";

    const isEmpty = currentRow.length === 1 && currentRow[0] === "";
    if (isEmpty) {
      currentRow = [];
      return null;
    }

    if (!headers) {
      headers = currentRow.map(canonicalizeHeader);
      currentRow = [];
      return null;
    }

    rowNumber += 1;
    const record: Record<string, string> = {};
    for (let i = 0; i < headers.length; i += 1) {
      const key = headers[i];
      if (!key) continue;
      if (!(key in record) || record[key] === "") {
        record[key] = currentRow[i] ?? "";
      }
    }
    currentRow = [];
    return { rowNumber, record };
  };

  for await (const chunk of stream) {
    const text = String(chunk);
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i] ?? "";

      if (isFirstChar) {
        isFirstChar = false;
        if (ch.charCodeAt(0) === 0xfeff) continue;
      }

      if (pendingQuote) {
        pendingQuote = false;
        if (ch === '"') {
          currentField += '"';
          continue;
        }
        inQuotes = false;
        // fall through to process `ch` outside quotes
      }

      if (inQuotes) {
        if (ch === '"') {
          pendingQuote = true;
        } else {
          if (currentField.length > MAX_FIELD_LEN) {
            throw new Error("CSV_FIELD_TOO_LARGE");
          }
          currentField += ch;
        }
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        if (currentRow.length >= MAX_COLUMNS) {
          throw new Error("CSV_TOO_MANY_COLUMNS");
        }
        currentRow.push(currentField.trim());
        currentField = "";
      } else if (ch === "\r") {
        continue;
      } else if (ch === "\n") {
        const emitted = finalizeRow();
        if (emitted) yield emitted;
      } else {
        if (currentField.length > MAX_FIELD_LEN) {
          throw new Error("CSV_FIELD_TOO_LARGE");
        }
        currentField += ch;
      }
    }
  }

  if (pendingQuote) {
    inQuotes = false;
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    const emitted = finalizeRow();
    if (emitted) yield emitted;
  }
}
