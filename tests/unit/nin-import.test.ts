import { describe, expect, it } from "vitest";
import type { NinRecord } from "../../scripts/etl/nin-source";
import {
  coreName,
  districtLookup,
  levelOf,
  matchPlaces,
  soundKey,
  tidyCase,
  transformNinRecords,
  type ExistingPlace,
} from "../../scripts/etl/nin-transform";

const PINCODES = new Map([
  ["230204", { lat: 25.71, lng: 81.51, state: "uttar pradesh" }],
  ["110001", { lat: 28.63, lng: 77.22, state: "delhi" }],
]);

const record = (over: Partial<NinRecord> = {}): NinRecord => ({
  srno: 1,
  health_facility_name: "KUNDA",
  address: "Main Road",
  street: "NA",
  landmark: "main road",
  locality: "\\N",
  pincode: 230204,
  landline_number: "05341-230123",
  latitude: 25.7123,
  longitude: 81.5123,
  facility_type: "Community Health Center",
  state_name: "Uttar Pradesh",
  district_name: "Pratapgarh *",
  taluka_name: "Kunda",
  ...over,
});

const run = (...records: NinRecord[]) =>
  transformNinRecords(records, PINCODES, new Map());

const place = (over: Partial<ExistingPlace> = {}): ExistingPlace => ({
  id: "fac_osm_node_1",
  name: "CHC Kunda",
  facilityType: null,
  city: "Kunda",
  district: "Pratapgarh",
  state: "Uttar Pradesh",
  pincode: "",
  latitude: 25.713,
  longitude: 81.513,
  locationApproximate: false,
  ...over,
});

describe("transformNinRecords", () => {
  it("builds a readable hospital from a bare place name", () => {
    const [row] = run(record()).rows;
    expect(row).toMatchObject({
      name: "Kunda Community Health Centre",
      facilityType: "COMMUNITY_HEALTH_CENTER",
      addressEn: "Main Road, Kunda, Pratapgarh",
      district: "Pratapgarh",
      pincode: "230204",
      phone: "+91 5341230123",
      locationApproximate: false,
      hasEmergency: false,
    });
  });

  it("leaves out sub centres, wards, deleted and notional entries", () => {
    const { rows } = run(
      record({ facility_type: "SubCentre" }),
      record({ facility_type: "Post Partum Unit" }),
      record({ health_facility_name: "To be deleted" }),
      record({ health_facility_name: "NOTIONAL Kunda" }),
      record({ health_facility_name: "Kunda Sub Centre" }),
      record({ health_facility_name: "Uttam Nagar", facility_type: "Others" }),
    );
    expect(rows).toEqual([]);
  });

  it("marks a row placed by PIN code as approximate and drops one without a place", () => {
    const { rows, skipped } = run(
      record({ latitude: "0", longitude: "0" }),
      record({ health_facility_name: "Rampur", latitude: "0", longitude: "0", pincode: "NA" }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.locationApproximate).toBe(true);
    expect(skipped.NO_LOCATION).toBe(1);
  });

  it("does not trust a rounded point or one in another state", () => {
    expect(run(record({ latitude: 25.71, longitude: 81.51 })).rows[0]?.locationApproximate).toBe(true);
    const [moved] = run(record({ latitude: 28.6312, longitude: 77.2212 })).rows;
    expect(moved).toMatchObject({ latitude: 25.71, locationApproximate: true });
  });

  it("does not trust a point far from the rest of the taluka, or shared by two villages", () => {
    const village = (i: number) =>
      record({ facility_type: "SubCentre", latitude: 25.7123 + i / 1000, longitude: 81.5123 });
    const far = record({ health_facility_name: "Rampur", latitude: 25.9923, longitude: 81.5123 });
    const { rows } = run(...[1, 2, 3, 4, 5].map(village), far);
    expect(rows[0]).toMatchObject({ latitude: 25.71, locationApproximate: true });
    const shared = run(record(), record({ health_facility_name: "Rampur" })).rows;
    expect(shared.map((row) => row.locationApproximate)).toEqual([true, true]);
  });

  it("keeps the entry with a usable point when a place is listed twice", () => {
    const { rows } = run(record({ latitude: "0", longitude: "0" }), record({ health_facility_name: "chckunda" }));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ latitude: 25.7123, locationApproximate: false });
  });

  it("moves a PIN code centre that its own villages contradict", () => {
    const wrong = new Map([["230204", { lat: 25.922, lng: 81.99, state: "uttar pradesh" }]]);
    const villages = [1, 2, 3, 4, 5].map((i) =>
      record({ facility_type: "SubCentre", latitude: 25.7123 + i / 500, longitude: 81.5123 }),
    );
    const { rows, pincodeOverrides } = transformNinRecords(
      [...villages, record({ latitude: "0", longitude: "0" })],
      wrong,
      new Map(),
    );
    expect(pincodeOverrides.get("230204")?.lng).toBeCloseTo(81.5123, 3);
    expect(rows[0]?.longitude).toBeCloseTo(81.5123, 3);
  });

  it("does not believe the middle of Patna for a village in Vaishali", () => {
    const patna = new Map([["844111", { lat: 25.8, lng: 85.3, state: "bihar" }]]);
    const { rows } = transformNinRecords(
      [
        record({ state_name: "Bihar", district_name: "Vaishali", taluka_name: "Belsar", pincode: 844111, latitude: 25.59115, longitude: 85.1389 }),
        record({ state_name: "Bihar", district_name: "Patna", facility_type: "SubCentre" }),
      ],
      patna,
      new Map(),
      [0, 1, 2, 3, 4].map((i) => ({ state: "Bihar", district: "Patna", latitude: 25.59 + i / 100, longitude: 85.13 })),
    );
    expect(rows[0]).toMatchObject({ latitude: 25.8, locationApproximate: true });
  });

  it("drops a phone number that several facilities share", () => {
    const { rows } = run(
      record(),
      record({ health_facility_name: "Rampur", latitude: 25.7323, longitude: 81.5323 }),
    );
    expect(rows.map((row) => row.phone)).toEqual([null, null]);
  });

  it("does not guess who runs a hospital of type Others", () => {
    const [row] = run(record({ health_facility_name: "Malar Hpl", facility_type: "Others" })).rows;
    expect(row).toMatchObject({ name: "Malar Hospital", facilityType: null });
  });
});

describe("matchPlaces", () => {
  const [chc] = run(record()).rows;

  it("recognises the same centre under another form of its name", () => {
    const { same, added } = matchPlaces([place()], [chc!]);
    expect([...same.keys()]).toEqual(["fac_osm_node_1"]);
    expect(added).toEqual([]);
  });

  it("adds a centre when only a private hospital has that name", () => {
    const { added } = matchPlaces([place({ name: "Kunda Hospital" })], [chc!]);
    expect(added).toHaveLength(1);
  });

  it("does not merge private hospitals whose names only begin alike", () => {
    const [vijaya] = run(record({ health_facility_name: "Vijaya Hospital", facility_type: "Others" })).rows;
    const { added } = matchPlaces([place({ name: "Dr. Vijayakumar Hospital" })], [vijaya!]);
    expect(added).toHaveLength(1);
  });

  it("copies nothing when two places fit equally well", () => {
    const [row] = run(record({ latitude: "0", longitude: "0" })).rows;
    const { same, covered } = matchPlaces(
      [place(), place({ id: "fac_osm_node_2", latitude: 25.76 })],
      [row!],
    );
    expect(same.size).toBe(0);
    expect(covered).toHaveLength(1);
  });
});

describe("names", () => {
  it("compares places, not spellings or kinds", () => {
    expect(coreName("Govt. P.H.C. Rampur")).toBe("rampur");
    expect(soundKey("srivilliputhur")).toBe(soundKey("srivilliputtur"));
    expect(levelOf("APHC Raghopur", null)).toBe("primary");
    expect(levelOf("Garg Hospital", null)).toBeNull();
    expect(tidyCase("CHC KUNDA")).toBe("CHC Kunda");
  });

  it("reuses the district spelling the site already has", () => {
    const known = districtLookup([{ state: "Delhi", district: "South West Delhi" }]);
    const { rows } = transformNinRecords(
      [record({ state_name: "Delhi", district_name: "South-West", pincode: 110001, latitude: 28.6312, longitude: 77.2212 })],
      PINCODES,
      known,
    );
    expect(rows[0]).toMatchObject({ district: "South West Delhi", city: "New Delhi" });
  });
});
