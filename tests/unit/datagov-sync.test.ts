import { describe, expect, it } from "vitest";
import { pickDialableNumber } from "@/lib/url-safety";
import {
  parseBedCount,
  resolveLocation,
  transformRecord,
} from "../../scripts/etl/datagov-transform";
import {
  loadPincodeCentroids,
  locateByPincode,
  median,
  normalizeStateName,
  parsePincodeCentroids,
} from "../../scripts/etl/pincode-centroids";

const pincodes = parsePincodeCentroids(
  [
    "pincode,latitude,longitude,state",
    "226001,26.8500,80.9400,uttar pradesh",
    "500001,17.3850,78.4867,andhra pradesh",
    "999,10,70,bad pin",
    "110001,0,0,delhi",
  ].join("\n"),
);

const base = {
  hospital_name: "City Hospital",
  state: "Uttar Pradesh",
  district: "Lucknow",
  _pincode: "226001",
  _location_coordinates: "NA",
};

function run(rec: Record<string, unknown>) {
  return transformRecord(rec, new Set(), new Set(), pincodes);
}

describe("data.gov.in hospital import", () => {
  it("keeps source coordinates exact", () => {
    const rec = { ...base, _location_coordinates: "26.9124, 80.9565" };
    expect(resolveLocation(rec, pincodes)).toMatchObject({ basis: "source" });
    const result = run(rec);
    expect(result.ok && result.row).toMatchObject({
      latitude: 26.9124,
      longitude: 80.9565,
      locationApproximate: false,
    });
  });

  it("places rows without usable coordinates by PIN code and flags them", () => {
    for (const raw of ["NA", "", "Error", "43.1938516, -71.5723953"]) {
      const rec = { ...base, _location_coordinates: raw };
      expect(resolveLocation(rec, pincodes)).toMatchObject({ basis: "pincode" });
      const result = run(rec);
      expect(result.ok && result.row).toMatchObject({
        latitude: 26.85,
        longitude: 80.94,
        locationApproximate: true,
      });
    }
  });

  it("does not trust coordinates far from the hospital's own PIN code", () => {
    // Real case: a Jammu hospital plotted in Lucknow showed up as "6 km away".
    const rec = { ...base, _location_coordinates: "32.7266, 74.8570" };
    expect(resolveLocation(rec, pincodes)).toMatchObject({ basis: "corrected" });
    const result = run(rec);
    expect(result.ok && result.row).toMatchObject({
      latitude: 26.85,
      longitude: 80.94,
      locationApproximate: true,
    });
    // With no PIN position to compare against, the source is all there is.
    expect(
      resolveLocation({ ...rec, _pincode: "226999" }, pincodes),
    ).toMatchObject({ basis: "source" });
  });

  it("rejects rows it cannot place instead of guessing", () => {
    expect(run({ ...base, _pincode: "0" })).toEqual({
      ok: false,
      reason: "INVALID_PINCODE",
    });
    expect(run({ ...base, _pincode: "226999" })).toEqual({
      ok: false,
      reason: "PINCODE_NOT_LOCATED",
    });
    expect(run({ ...base, state: "Kerala" })).toEqual({
      ok: false,
      reason: "PINCODE_STATE_MISMATCH",
    });
  });

  it("accepts pre-2014 Andhra Pradesh labels on Telangana PIN codes", () => {
    expect(normalizeStateName("TELANGANA")).toBe("andhra pradesh");
    for (const state of ["Andhra Pradesh", "Telangana"]) {
      expect(locateByPincode(pincodes, "500001", state).ok).toBe(true);
    }
  });

  it("keeps the first of two duplicate rows", () => {
    const keys = new Set<string>();
    const slugs = new Set<string>();
    const exact = { ...base, _location_coordinates: "26.9124, 80.9565" };
    const first = transformRecord(exact, keys, slugs, pincodes);
    expect(first.ok && first.row.locationApproximate).toBe(false);
    expect(transformRecord(base, keys, slugs, pincodes)).toEqual({
      ok: false,
      reason: "DUPLICATE",
    });
  });

  it("stores a missing phone as null, never as the 108 helpline", () => {
    const missing = run({ ...base, telephone: "NA", mobile_number: "0" });
    expect(missing.ok && missing.row.phone).toBeNull();
    const present = run({ ...base, telephone: "0522 2256300" });
    expect(present.ok && present.row.phone).toBe("0522 2256300");
  });

  it("cleans literal \\n text without changing the page link", () => {
    const result = run({
      ...base,
      hospital_name: "CGHS Dispensary No.III,\\nSecunderabad",
      specialties: "Cardiac Yoga,\\nCardiology\\nUrology",
    });
    expect(result.ok && result.row).toMatchObject({
      name: "CGHS Dispensary No.III, Secunderabad",
      slug: "cghs-dispensary-no-iii-nsecunderabad-226001",
      specialties: ["Cardiac Yoga", "Cardiology", "Urology"],
    });
  });

  it("ignores phone numbers typed into the bed count column", () => {
    expect(parseBedCount("750")).toBe(750);
    for (const raw of ["9686825522", "044 24341982", "044 1, 044 2", "NA", null]) {
      expect(parseBedCount(raw)).toBe(0);
    }
  });

  it("ships a PIN table that covers states missing from the exact rows", () => {
    const table = loadPincodeCentroids();
    expect(table.size).toBeGreaterThan(19_000);
    for (const pin of ["226001", "600001", "700001", "302001", "141001"]) {
      expect(table.has(pin)).toBe(true);
    }
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
});

describe("pickDialableNumber", () => {
  it("dials the first number when a field lists several", () => {
    expect(pickDialableNumber("040 30418888, 040 66668888")).toEqual({
      href: "tel:04030418888",
      label: "040 30418888",
    });
    expect(pickDialableNumber("\\n09760038442")?.label).toBe("09760038442");
    expect(pickDialableNumber("+91-11-26588500")?.href).toBe(
      "tel:+91-11-26588500",
    );
  });

  it("falls through to the next field and skips non-numbers", () => {
    expect(pickDialableNumber("Extn-777", "277444")?.label).toBe("277444");
    expect(pickDialableNumber("1066")?.href).toBe("tel:1066");
    expect(pickDialableNumber(null, "", "Extn-777")).toBeNull();
  });
});
