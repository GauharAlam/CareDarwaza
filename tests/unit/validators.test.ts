import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/lib/env";
import { coordToCell, parseCellId } from "@/lib/geo/grid";
import {
  bloodComponentInputSchema,
  bloodGroupInputSchema,
  bloodQuerySchema,
  doctorsQuerySchema,
  facilitiesQuerySchema,
  facilityIdParamSchema,
  mapGridCellSchema,
  mapGridQuerySchema,
} from "@/lib/validators";

describe("Zod validators — geospatial & boundary edge cases", () => {
  it("accepts valid Indian mainland and island coordinates", () => {
    const cases = [
      { lat: "6.75", lng: "93.83" }, // Indira Point (A&N)
      { lat: "10.5667", lng: "72.6417" }, // Kavaratti (Lakshadweep)
      { lat: "34.1526", lng: "77.5771" }, // Leh (Ladakh)
      { lat: "28.0", lng: "97.4" }, // Arunachal Pradesh
    ];
    for (const c of cases) {
      const parsed = facilitiesQuerySchema.safeParse(c);
      expect(parsed.success, `Expected valid coords ${JSON.stringify(c)}`).toBe(true);
    }
  });

  it("rejects out-of-bounds, NaN, and unpaired lat/lng coordinates", () => {
    expect(facilitiesQuerySchema.safeParse({ lat: "999", lng: "77.2" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ lat: "2.0", lng: "77.2" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ lat: "28.5", lng: "120.5" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ lat: "28.5", lng: "NaN" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ lat: "28.5" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ lng: "77.2" }).success).toBe(false);
  });

  it("rejects inverted or out-of-India map bounding boxes", () => {
    expect(
      mapGridQuerySchema.safeParse({ minLat: "30", maxLat: "20", minLng: "70", maxLng: "80" }).success,
    ).toBe(false);
    expect(
      mapGridQuerySchema.safeParse({ minLat: "10", maxLat: "20", minLng: "85", maxLng: "75" }).success,
    ).toBe(false);
    expect(
      mapGridQuerySchema.safeParse({ minLat: "1", maxLat: "20", minLng: "70", maxLng: "80" }).success,
    ).toBe(false);
  });

  it("rejects malformed or out-of-bounds cell IDs", () => {
    expect(facilitiesQuerySchema.safeParse({ cellId: "g25_1_2; DROP TABLE" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ cellId: "g99_100_100" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ cellId: "g25_999_999" }).success).toBe(false);
    const delhiCell = coordToCell(28.5672, 77.21);
    expect(parseCellId(delhiCell.cellId)?.cellId).toBe(delhiCell.cellId);
    expect(facilitiesQuerySchema.safeParse({ cellId: delhiCell.cellId }).success).toBe(true);
  });
});

describe("Zod validators — SQL injection strings & strict allowlists", () => {
  it("allows literal search text in `q` (for parameterized SQL) while rejecting oversized input", () => {
    const sqliPayloads = [
      "'; DROP TABLE facilities; --",
      "1' OR '1'='1",
      "AIIMS' UNION SELECT password FROM users --",
    ];
    for (const payload of sqliPayloads) {
      const parsed = facilitiesQuerySchema.safeParse({ q: payload });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.q).toBe(payload);
      }
    }
    expect(facilitiesQuerySchema.safeParse({ q: "a".repeat(101) }).success).toBe(false);
  });

  it("rejects SQL injection characters in strict identifiers (regNo, facility id)", () => {
    expect(doctorsQuerySchema.safeParse({ regNo: "DMC'; DROP TABLE doctors;--" }).success).toBe(false);
    expect(doctorsQuerySchema.safeParse({ regNo: "DMC' OR 1=1" }).success).toBe(false);
    expect(doctorsQuerySchema.safeParse({ regNo: "DMC-48219" }).success).toBe(true);
    expect(doctorsQuerySchema.safeParse({ regNo: "NMC/2020/48219" }).success).toBe(true);

    expect(facilityIdParamSchema.safeParse({ id: "aiims'; DROP TABLE--" }).success).toBe(false);
    expect(facilityIdParamSchema.safeParse({ id: "../../etc/passwd" }).success).toBe(false);
    expect(facilityIdParamSchema.safeParse({ id: "aiims-new-delhi" }).success).toBe(true);
  });

  it("rejects unknown filter chips and enforces limit/page bounds", () => {
    expect(facilitiesQuerySchema.safeParse({ filters: "emergency,unknown_chip" }).success).toBe(false);
    expect(facilitiesQuerySchema.safeParse({ filters: "emergency,icu" }).success).toBe(true);
    expect(facilitiesQuerySchema.safeParse({ limit: "999" }).success).toBe(false);
    expect(doctorsQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
    expect(doctorsQuerySchema.safeParse({ page: "-1" }).success).toBe(false);
  });
});

describe("Zod validators — blood groups, components & strict map cell contract", () => {
  it("normalizes blood group and component aliases", () => {
    expect(bloodGroupInputSchema.parse("A+")).toBe("A_POS");
    expect(bloodGroupInputSchema.parse("o-")).toBe("O_NEG");
    expect(bloodGroupInputSchema.parse("AB_NEG")).toBe("AB_NEG");
    expect(bloodComponentInputSchema.parse("FFP")).toBe("PLASMA");
    expect(bloodComponentInputSchema.parse("Fresh Frozen Plasma")).toBe("PLASMA");
    expect(bloodComponentInputSchema.parse("RBC")).toBe("PRBC");
    expect(bloodComponentInputSchema.parse("SDP")).toBe("PLATELETS");
    expect(bloodComponentInputSchema.parse("WB")).toBe("WHOLE_BLOOD");
  });

  it("rejects invalid blood groups and components", () => {
    for (const invalid of ["X+", "INVALID", "O++", "H-", "C_POS"]) {
      expect(bloodGroupInputSchema.safeParse(invalid).success).toBe(false);
      expect(bloodQuerySchema.safeParse({ group: invalid }).success).toBe(false);
    }
    expect(bloodComponentInputSchema.safeParse("SERUM").success).toBe(false);
    expect(bloodQuerySchema.safeParse({ component: "SERUM" }).success).toBe(false);
  });

  it("enforces strict map cell schema rejecting leaked raw hospital fields", () => {
    const validCell = {
      cellId: "g25_126_305",
      centerLat: 28.6004,
      centerLng: 77.2248,
      primaryState: "Delhi",
      primaryDistrict: "New Delhi",
      primaryDistrictHi: "नई दिल्ली",
      facilityCount: 12,
      verifiedCount: 10,
      emergencyCount: 9,
      bloodBankCount: 4,
      matchingBloodUnits: 18,
      isIsland: false,
    };
    expect(mapGridCellSchema.safeParse(validCell).success).toBe(true);
    expect(
      mapGridCellSchema.safeParse({ ...validCell, name: "AIIMS New Delhi" }).success,
    ).toBe(false);
    expect(
      mapGridCellSchema.safeParse({ ...validCell, phone: "+91-11-26588500" }).success,
    ).toBe(false);
  });
});

describe("Environment validator", () => {
  it("rejects unpaired Redis credentials and missing DATABASE_URL in production", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "development",
        UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
      }),
    ).toThrow(/UPSTASH_REDIS_REST_TOKEN/);

    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        ALLOW_DEMO_DATASET: "false",
      }),
    ).toThrow(/DATABASE_URL/);

    const validDemoProd = parseServerEnv({
      NODE_ENV: "production",
      ALLOW_DEMO_DATASET: "true",
    });
    expect(validDemoProd.ALLOW_DEMO_DATASET).toBe(true);
  });
});
