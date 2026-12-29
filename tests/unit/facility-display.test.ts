import { describe, expect, it } from "vitest";
import {
  formatFacilityArea,
  getFacilityTypeLabel,
  isUnlikelyForEmergency,
  listMissingInfo,
  splitCapabilities,
} from "@/lib/facility-display";
import {
  buildDirectionsUrl,
  buildWhatsAppShareUrl,
} from "@/lib/facility-links";
import { mapFacilityType } from "../../scripts/etl/facility-type";
import { parsePincodeCentroids } from "../../scripts/etl/pincode-centroids";
import { transformRecord } from "../../scripts/etl/datagov-transform";

const none = {
  hasEmergency: false,
  hasIcu: false,
  hasBloodBank: false,
  hasDelivery: false,
  hasPediatrics: false,
  hasDialysis: false,
  is24x7: false,
};

describe("mapFacilityType", () => {
  it("never calls a hospital government when the source does not say so", () => {
    for (const name of ["Rakshak Hospital", "Vasan Eye Care Hospital", ""]) {
      expect(mapFacilityType("", "", name)).toBeNull();
    }
    expect(mapFacilityType("", "Hospital", "City Hospital")).toBeNull();
  });

  it("trusts the source category over the name", () => {
    expect(mapFacilityType("Public/ Government", "", "City Trust")).toBe(
      "GOVERNMENT",
    );
    expect(mapFacilityType("Private", "", "Near Civil Hospital Clinic")).toBe(
      "PRIVATE",
    );
    expect(mapFacilityType("AIIMS_TERTIARY", "", "")).toBe("AIIMS_TERTIARY");
  });

  it("reads clear names and ignores look-alike letters inside words", () => {
    expect(mapFacilityType("", "", "PHC Jagudan")).toBe("GOVERNMENT");
    expect(mapFacilityType("", "", "Chc Vadali")).toBe(
      "COMMUNITY_HEALTH_CENTER",
    );
    expect(mapFacilityType("", "", "Erode Trust Hospital")).toBe("TRUST");
    expect(mapFacilityType("", "", "Gangotri Homes Pvt Ltd")).toBe("PRIVATE");
    // "NGO", "CHC" and "TERTIARY" used to match here.
    expect(mapFacilityType("", "", "Amma Eye Hospital Ongole")).toBeNull();
    expect(mapFacilityType("", "", "Sangh - Kachchh")).toBeNull();
    expect(mapFacilityType("", "", "Inscol Tertiary Care Hospital")).toBeNull();
  });
});

describe("missing details", () => {
  const empty = { capabilities: none, totalBeds: 0, icuBeds: 0, specialties: [] };

  it("lists only what is really unknown", () => {
    expect(listMissingInfo(empty).map(({ en }) => en)).toEqual([
      "services",
      "number of beds",
      "specialties",
    ]);
    expect(
      listMissingInfo({
        capabilities: { ...none, hasIcu: true },
        totalBeds: 50,
        icuBeds: 0,
        specialties: ["Cardiology"],
      }),
    ).toEqual([]);
  });

  it("writes the area without repeats or an empty PIN code", () => {
    const area = { district: "South Delhi", state: "Delhi", pincode: "110025" };
    expect(formatFacilityArea(area)).toBe("South Delhi, Delhi 110025");
    expect(formatFacilityArea({ ...area, district: "Delhi", pincode: "" })).toBe(
      "Delhi",
    );
  });
});

describe("emergency hours", () => {
  it("does not claim 24x7 just because an emergency number exists", () => {
    const pincodes = parsePincodeCentroids(
      "pincode,latitude,longitude,state\n226001,26.85,80.94,uttar pradesh",
    );
    const run = (extra: Record<string, string>) => {
      const result = transformRecord(
        {
          hospital_name: "City Hospital",
          state: "Uttar Pradesh",
          _pincode: "226001",
          emergency_num: "0522 2256300",
          ...extra,
        },
        new Set(),
        new Set(),
        pincodes,
      );
      return result.ok ? result.row : null;
    };
    expect(run({})).toMatchObject({ hasEmergency: true, is24x7: false });
    expect(run({ _emergency_services: "24 Hours" })).toMatchObject({
      hasEmergency: true,
      is24x7: true,
    });
  });
});

describe("splitCapabilities", () => {
  it("reports unlisted services as unknown", () => {
    const { known, unknown } = splitCapabilities({
      capabilities: { ...none, hasEmergency: true },
    });
    expect(known.map((c) => c.label.en)).toEqual(["Emergency"]);
    expect(unknown).toHaveLength(5);
    expect(getFacilityTypeLabel(null).en).toContain("not known");
  });

  it("says 24x7 only when the hours are confirmed", () => {
    const { known } = splitCapabilities({
      capabilities: { ...none, hasEmergency: true, is24x7: true },
    });
    expect(known[0]?.label.en).toBe("24×7 Emergency");
  });
});

describe("isUnlikelyForEmergency", () => {
  it("hides single-purpose clinics and keeps general hospitals", () => {
    for (const name of [
      "Smile Dental Clinic",
      "Eye-Q Super Speciality Eye Hospitals, Gomti Nagar",
      "CGHS Dispensary No.2",
      "SPUHC Abul Fazal",
      "Colaba Health Post",
      "Allipuram Urban Health Centre",
      "MCW Lajpat Nagar",
    ]) {
      expect(isUnlikelyForEmergency(name), name).toBe(true);
    }
    for (const name of [
      "City General and Eye Hospital",
      "Sadbhavna Medical and Trauma Centre",
      "Centre Hospital",
      "Anand Nursing Home",
      "CHC Kunda",
      "Ramgarh Primary Health Centre",
    ]) {
      expect(isUnlikelyForEmergency(name), name).toBe(false);
    }
  });
});

describe("share and directions links", () => {
  const facility = {
    slug: "city-hospital-226001",
    name: "City *Best* Hospital & Clinic",
    nameHi: "सिटी अस्पताल",
    addressEn: "1 MG Road",
    addressHi: "1 एमजी रोड",
    district: "Lucknow",
    state: "Uttar Pradesh",
    pincode: "226001",
    latitude: 26.85,
    longitude: 80.94,
    locationApproximate: false,
    phone: null as string | null,
    emergencyPhone: null as string | null,
  };
  const textOf = (url: string) => new URL(url).searchParams.get("text") ?? "";

  it("puts everything a family member needs in the message", () => {
    const text = textOf(
      buildWhatsAppShareUrl(
        { ...facility, phone: "0522 2256300, 0522 2256301" },
        { origin: "https://example.org", lang: "en" },
      ),
    );
    expect(text).toContain("*City Best Hospital & Clinic*");
    expect(text).toContain("Phone: 0522 2256300\n");
    expect(text).toContain("query=26.85%2C80.94");
    expect(text).toContain("https://example.org/hospital/city-hospital-226001");
    expect(text).toContain("112");
  });

  it("is honest about a missing phone and works in Hindi", () => {
    const text = textOf(
      buildWhatsAppShareUrl(facility, { origin: null, lang: "hi" }),
    );
    expect(text).toContain("*सिटी अस्पताल*");
    expect(text).toContain("फ़ोन: उपलब्ध नहीं");
    expect(text).not.toContain("/hospital/");
  });

  it("searches by address when the position is only approximate", () => {
    const url = buildDirectionsUrl({ ...facility, locationApproximate: true });
    expect(new URL(url).searchParams.get("query")).toContain("1 MG Road");
  });
});
