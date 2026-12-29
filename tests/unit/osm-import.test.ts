import { describe, expect, it } from "vitest";
import {
  dropDuplicateRows,
  normalizeDelhiDistrict,
  parseDelhiPhones,
  transformOsmElement,
  type OsmElement,
} from "../../scripts/etl/osm-transform";
import { parsePincodeCentroids } from "../../scripts/etl/pincode-centroids";

const pincodes = parsePincodeCentroids(
  [
    "pincode,latitude,longitude,state",
    "110025,28.5614,77.2788,delhi",
    "201301,28.5800,77.3300,uttar pradesh",
  ].join("\n"),
);

const element = (tags: Record<string, string>, id = 1): OsmElement => ({
  type: "node",
  id,
  lat: 28.5617,
  lon: 77.2836,
  tags: { name: "City Hospital", ...tags },
});

describe("OpenStreetMap Delhi import", () => {
  it("keeps the mapped position as exact and leaves unknown details empty", () => {
    expect(transformOsmElement(element({}), pincodes)).toMatchObject({
      id: "fac_osm_node_1",
      state: "Delhi",
      district: "Delhi",
      pincode: "",
      locationApproximate: false,
      facilityType: null,
      phone: null,
      hasEmergency: false,
      totalBeds: 0,
    });
  });

  it("skips places whose address is in another state, and drops invalid PINs", () => {
    const pin = (value: string) =>
      transformOsmElement(element({ "addr:postcode": value }), pincodes)?.pincode;
    expect(pin("110 025")).toBe("110025");
    expect(pin("201301")).toBeUndefined();
    expect(pin("1243")).toBe("");
  });

  it("makes Delhi phone numbers dialable from anywhere", () => {
    expect(parseDelhiPhones("42811114")).toBe("011-42811114");
    expect(parseDelhiPhones("1123983011")).toBe("011-23983011");
    expect(parseDelhiPhones("+91-011-3232-9996;+91-93109-40099")).toBe(
      "011-32329996, +91 9310940099",
    );
    expect(parseDelhiPhones("+91 11 4318 9000", "011 4318 9000")).toBe(
      "011-43189000",
    );
    for (const bad of ["1.13E+42", "12345", "", undefined]) {
      expect(parseDelhiPhones(bad)).toBeNull();
    }
  });

  it("normalizes district spellings and does not invent one", () => {
    expect(normalizeDelhiDistrict("South West")).toBe("South West Delhi");
    expect(normalizeDelhiDistrict("SOUTH EAST DELHI")).toBe("South East Delhi");
    expect(normalizeDelhiDistrict("Shahdara")).toBe("Shahdara");
    expect(normalizeDelhiDistrict("Faridabad")).toBe("Delhi");
    expect(normalizeDelhiDistrict(undefined)).toBe("Delhi");
  });

  it("skips animal hospitals and merges only nearby duplicates", () => {
    expect(
      transformOsmElement(element({ name: "Bagheera Veterinary Hospital" }), pincodes),
    ).toBeNull();
    const point = transformOsmElement(element({}, 1), pincodes)!;
    const building = transformOsmElement(element({ phone: "42811114" }, 2), pincodes)!;
    const branch = { ...point, id: "far", latitude: 28.7 };
    const kept = dropDuplicateRows([point, building, branch]);
    expect(kept.map((row) => row.id).sort()).toEqual(["fac_osm_node_2", "far"]);
  });
});
