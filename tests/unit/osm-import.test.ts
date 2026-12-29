import { describe, expect, it } from "vitest";
import type { NormalizedRow } from "../../scripts/etl/datagov-transform";
import { addRegions } from "../../scripts/etl/osm-source";
import {
  dropDuplicateRows,
  findPincodeOverrides,
  isNotAHospital,
  matchExisting,
  parseIndianPhones,
  transformOsmHospital,
} from "../../scripts/etl/osm-transform";
import { parsePincodeCentroids } from "../../scripts/etl/pincode-centroids";
import { extractPhones } from "../../scripts/etl/website-phones";

const pincodes = parsePincodeCentroids(
  [
    "pincode,latitude,longitude,state",
    "110025,28.5614,77.2788,delhi",
    "201301,28.5800,77.3300,uttar pradesh",
    "201002,28.6700,77.4400,uttar pradesh",
    "600026,12.6000,80.2000,tamil nadu",
  ].join("\n"),
);

const hospital = (
  tags: Record<string, string> = {},
  id = 1,
  position = { lat: 28.5617, lon: 77.2836 },
) => ({
  element: {
    type: "node" as const,
    id,
    ...position,
    tags: { name: "Holy Cross Hospital", ...tags },
  },
  state: "Delhi",
  district: "South East Delhi",
});

const row = (tags: Record<string, string> = {}, id = 1): NormalizedRow =>
  transformOsmHospital(hospital(tags, id), pincodes)!;

describe("OpenStreetMap import", () => {
  it("keeps the mapped position as exact and leaves unknown details empty", () => {
    expect(row()).toMatchObject({
      id: "fac_osm_node_1",
      state: "Delhi",
      district: "South East Delhi",
      pincode: "",
      locationApproximate: false,
      facilityType: null,
      phone: null,
      hasEmergency: false,
      totalBeds: 0,
    });
  });

  it("does not trust an entry whose address and position contradict each other", () => {
    expect(row({ "addr:postcode": "110 025" }).pincode).toBe("110025");
    // Unknown PIN codes and a neighbouring state's nearby PIN are left out.
    expect(row({ "addr:postcode": "1243" }).pincode).toBe("");
    expect(row({ "addr:postcode": "201301" }).pincode).toBe("");
    // An address 19 km away in Ghaziabad.
    expect(
      transformOsmHospital(hospital({ "addr:postcode": "201002" }), pincodes),
    ).toBeNull();
  });

  it("makes phone numbers dialable from anywhere", () => {
    expect(parseIndianPhones("Kerala", "0467 2201794")).toBe("+91 4672201794");
    expect(parseIndianPhones("Karnataka", "+91-80-40222555")).toBe("+91 8040222555");
    expect(parseIndianPhones("Bihar", "918000176428")).toBe("+91 8000176428");
    expect(parseIndianPhones("Bihar", "1800 121 4567")).toBe("18001214567");
    expect(parseIndianPhones("Delhi", "42811114", "+91-011-4281-1114")).toBe(
      "011-42811114",
    );
    // A local number without its area code only works in Delhi.
    expect(parseIndianPhones("Andhra Pradesh", "08842353577; 2353677")).toBe(
      "+91 8842353577",
    );
    for (const bad of ["1.13E+42", "223728", "0000000000", "", undefined]) {
      expect(parseIndianPhones("Bihar", bad)).toBeNull();
    }
  });

  it("leaves out animal hospitals, shops, schools and dental clinics", () => {
    for (const name of [
      "Government Vetinary Hospital",
      "vetarinary dispensary punnayur",
      "Pashu Hospital, Mehgaon",
      "Medical Shop",
      "ZPPH School",
      "Jayprakash Infotech",
      "SEEMA MEDICOS",
      "JRC Pharma",
      "Chaudhary X-Ray Point",
      "Jain Dental Clinic",
    ]) {
      expect(isNotAHospital(name), name).toBe(true);
    }
    for (const name of [
      "Pashupati Nath Memorial Research Hospital",
      "Railway School Road Hospital",
      "Goa Medical College",
      "Life Care",
      "Apollo Clinic & Pharmacy",
      "Government Dental College",
      "Medical Chambers Road Hospital",
    ]) {
      expect(isNotAHospital(name), name).toBe(false);
    }
  });

  it("merges only nearby duplicates and prefers the one with a phone", () => {
    const branch = { ...row(), id: "far", latitude: 28.7 };
    const kept = dropDuplicateRows([row(), row({ phone: "42811114" }, 2), branch]);
    expect(kept.map(({ id }) => id).sort()).toEqual(["fac_osm_node_2", "far"]);
  });

  it("moves a PIN code centre that several mapped hospitals contradict", () => {
    const at = (id: number, lat: number) =>
      hospital({ "addr:postcode": "600026" }, id, { lat, lon: 80.21 });
    const three = [at(1, 13.05), at(2, 13.051), at(3, 13.052)];
    expect(findPincodeOverrides(three, pincodes).get("600026")).toMatchObject({
      lat: 13.051,
      state: "tamil nadu",
    });
    expect(findPincodeOverrides(three.slice(0, 2), pincodes).size).toBe(0);
  });

  it("fills in a district only when the neighbours agree", () => {
    const at = (id: number, district?: string) =>
      hospital(district ? { "addr:district": district } : {}, id, {
        lat: 28.56 + id / 1000,
        lon: 77.28,
      }).element;
    const unknown = at(9);
    const districtOf = (names: string[]) =>
      addRegions([unknown, ...names.map((name, i) => at(i + 1, name))], pincodes)[0];
    const same = ["South East", "SOUTH EAST DELHI", "South East Delhi", "South East", "South East"];
    expect(districtOf(same)).toMatchObject({
      state: "Delhi",
      district: "South East Delhi",
    });
    expect(districtOf([...same.slice(1), "South"])?.district).toBeNull();
  });
});

describe("matching with the government list", () => {
  const existing = {
    id: "gov",
    name: "Holy Cross Hospital Pvt. Ltd.",
    pincode: "110025",
    latitude: 28.5614,
    longitude: 77.2788,
    locationApproximate: true,
  };
  const mapped = row({ "addr:postcode": "110025" });

  it("matches the same name in the same PIN code", () => {
    expect(matchExisting([existing], [mapped]).get("gov")?.id).toBe(mapped.id);
    expect(
      matchExisting([{ ...existing, pincode: "110020" }], [mapped]).size,
    ).toBe(0);
  });

  it("does not guess for common names or between two candidates", () => {
    const common = { ...existing, name: "Government Hospital" };
    expect(
      matchExisting([common], [{ ...mapped, name: "Government Hospital" }]).size,
    ).toBe(0);
    const other = { ...mapped, id: "other", latitude: 28.6 };
    expect(matchExisting([existing], [mapped, other]).size).toBe(0);
  });
});

describe("phone numbers from hospital websites", () => {
  const page = (title: string) =>
    `<title>${title}</title><a href="tel:+91%2098765%2043210">Call</a>`;

  it("takes a call link only when the page names the hospital", () => {
    expect(extractPhones(page("Holy Cross Hospital"), "Holy Cross Hospital", "Goa")).toBe(
      "+91 9876543210",
    );
    expect(extractPhones(page("Domain for sale"), "Holy Cross Hospital", "Goa")).toBeNull();
    expect(extractPhones("<p>Holy Cross 9876543210</p>", "Holy Cross", "Goa")).toBeNull();
  });
});
