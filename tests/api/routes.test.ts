import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET as getBlood } from "@/app/api/blood/route";
import { GET as getDoctors } from "@/app/api/doctors/route";
import { GET as getFacilityById } from "@/app/api/facilities/[id]/route";
import { GET as getFacilities } from "@/app/api/facilities/route";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getLocations } from "@/app/api/locations/route";
import { GET as getMapGrid } from "@/app/api/map/grid/route";
import { GET as getStats } from "@/app/api/stats/summary/route";

describe("API Route Handlers — envelope contract, validation & fallback", () => {
  it("GET /api/facilities returns AIIMS Patna filtered by Emergency + ICU", async () => {
    const req = new NextRequest(
      "http://localhost/api/facilities?q=AIIMS%20Patna&filters=emergency,icu",
    );
    const res = await getFacilities(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.error).toBeNull();
    expect(body.meta.source).toBe("demo");
    expect(body.data.items.some((f: { slug: string }) => f.slug === "aiims-patna")).toBe(true);
  });

  it("GET /api/facilities safely handles SQL injection string in q and rejects invalid lat", async () => {
    const sqliReq = new NextRequest(
      "http://localhost/api/facilities?q=%27%3B%20DROP%20TABLE%20facilities%3B%20--",
    );
    const sqliRes = await getFacilities(sqliReq);
    expect(sqliRes.status).toBe(200);
    const sqliBody = await sqliRes.json();
    expect(sqliBody.error).toBeNull();
    expect(sqliBody.data.items).toEqual([]);

    const badLatReq = new NextRequest("http://localhost/api/facilities?lat=999&lng=77.2");
    const badLatRes = await getFacilities(badLatReq);
    expect(badLatRes.status).toBe(400);
    const badLatBody = await badLatRes.json();
    expect(badLatBody.error?.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/facilities/[id] returns full detail, 404 on miss, and 400 on bad slug", async () => {
    const okRes = await getFacilityById(
      new NextRequest("http://localhost/api/facilities/aiims-new-delhi"),
      { params: Promise.resolve({ id: "aiims-new-delhi" }) },
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.data.facility.slug).toBe("aiims-new-delhi");
    expect(okBody.data.nearbyFacilities.length).toBeGreaterThan(0);

    const missRes = await getFacilityById(
      new NextRequest("http://localhost/api/facilities/does-not-exist-999"),
      { params: Promise.resolve({ id: "does-not-exist-999" }) },
    );
    expect(missRes.status).toBe(404);
    expect((await missRes.json()).error?.code).toBe("NOT_FOUND");

    const badRes = await getFacilityById(
      new NextRequest("http://localhost/api/facilities/bad..slug!!"),
      { params: Promise.resolve({ id: "bad..slug!!" }) },
    );
    expect(badRes.status).toBe(400);
    expect((await badRes.json()).error?.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/blood normalizes FFP->PLASMA and rejects invalid blood groups", async () => {
    const okRes = await getBlood(
      new NextRequest("http://localhost/api/blood?group=O%2B&component=FFP&inStockOnly=true"),
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.error).toBeNull();
    expect(okBody.data.summary.totalCentres).toBeGreaterThan(0);
    for (const item of okBody.data.items) {
      expect(item.bloodGroup).toBe("O_POS");
      expect(item.component).toBe("PLASMA");
    }

    const badRes = await getBlood(
      new NextRequest("http://localhost/api/blood?group=INVALID_GROUP"),
    );
    expect(badRes.status).toBe(400);
    expect((await badRes.json()).error?.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/doctors omits private HPR IDs and rejects invalid limits", async () => {
    const okRes = await getDoctors(
      new NextRequest("http://localhost/api/doctors?verifiedOnly=true&limit=10"),
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.data.items.length).toBeGreaterThan(0);
    for (const doc of okBody.data.items) {
      expect("hprIdPublic" in doc).toBe(false);
      expect(doc.verificationStatus).toBe("VERIFIED");
    }

    const badRes = await getDoctors(
      new NextRequest("http://localhost/api/doctors?limit=999"),
    );
    expect(badRes.status).toBe(400);
    expect((await badRes.json()).error?.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/map/grid strictly emits pre-binned cells with zero raw hospital fields", async () => {
    const okRes = await getMapGrid(
      new NextRequest(
        "http://localhost/api/map/grid?minLat=6.5&maxLat=37.5&minLng=68&maxLng=97.5&mode=nearby",
      ),
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.data.cellSizeKm).toBe(25);
    expect(okBody.data.cells.length).toBeGreaterThan(1000);
    const allowedKeys = new Set([
      "cellId",
      "centerLat",
      "centerLng",
      "primaryState",
      "primaryDistrict",
      "primaryDistrictHi",
      "facilityCount",
      "verifiedCount",
      "emergencyCount",
      "bloodBankCount",
      "matchingBloodUnits",
      "isIsland",
    ]);
    for (const key of Object.keys(okBody.data.cells[0])) {
      expect(allowedKeys.has(key)).toBe(true);
    }

    const badRes = await getMapGrid(
      new NextRequest("http://localhost/api/map/grid?minLat=50&maxLat=10"),
    );
    expect(badRes.status).toBe(400);
  });

  it("GET /api/locations, /api/stats/summary, and /api/health respond with valid envelopes", async () => {
    const locRes = await getLocations(
      new NextRequest("http://localhost/api/locations?state=BR&includeCounts=true"),
    );
    expect(locRes.status).toBe(200);
    const locBody = await locRes.json();
    expect(locBody.data.states.some((s: { code: string }) => s.code === "BR")).toBe(true);
    expect(locBody.data.districts.length).toBeGreaterThan(0);

    const allLocRes = await getLocations(
      new NextRequest("http://localhost/api/locations?includeCounts=true"),
    );
    expect((await allLocRes.json()).data.states).toHaveLength(36);

    const statsRes = await getStats(
      new NextRequest("http://localhost/api/stats/summary?lang=hi"),
    );
    expect(statsRes.status).toBe(200);
    const statsBody = await statsRes.json();
    expect(statsBody.data.totalFacilities).toBeGreaterThanOrEqual(120);
    expect(statsBody.data.bloodCentreCount).toBe(60);

    const healthRes = await getHealth(
      new NextRequest("http://localhost/api/health"),
    );
    expect(healthRes.status).toBe(200);
    const healthBody = await healthRes.json();
    expect(healthBody.data.demoModeEnabled).toBe(true);
  });
});
