import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { GET as syncBloodStock } from "@/app/api/cron/sync-blood-stock/route";
import { resetServerEnvCache } from "@/lib/env";

describe("GET /api/cron/sync-blood-stock — auth & graceful fallback", () => {
  afterEach(() => {
    delete process.env.CRON_SECRET;
    resetServerEnvCache();
  });

  it("returns 503 when CRON_SECRET is not configured", async () => {
    delete process.env.CRON_SECRET;
    const res = await syncBloodStock(
      new NextRequest("http://localhost/api/cron/sync-blood-stock"),
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error?.code).toBe("INTERNAL_ERROR");
  });

  it("returns 401 when bearer token is missing or incorrect", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-123456";
    const missing = await syncBloodStock(
      new NextRequest("http://localhost/api/cron/sync-blood-stock"),
    );
    expect(missing.status).toBe(401);

    const wrong = await syncBloodStock(
      new NextRequest("http://localhost/api/cron/sync-blood-stock", {
        headers: { Authorization: "Bearer wrong-token" },
      }),
    );
    expect(wrong.status).toBe(401);
  });

  it("returns 200 with skipped_unconfigured when authorized and GOV_BLOOD_API_URL is unset", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-123456";
    process.env.ALLOW_DEMO_DATASET = "true";
    resetServerEnvCache();

    const ok = await syncBloodStock(
      new NextRequest("http://localhost/api/cron/sync-blood-stock", {
        headers: { Authorization: "Bearer super-secret-cron-token-123456" },
      }),
    );
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.error).toBeNull();
    expect(body.data.status).toBe("skipped_unconfigured");
    expect(body.data.fetchedCount).toBeGreaterThan(0);
    expect(typeof body.data.lastSyncedAt).toBe("string");
  });
});
