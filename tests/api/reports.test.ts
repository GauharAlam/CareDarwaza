import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/facilities/[id]/reports/route";
import { facilityReportBodySchema, normalizeIndianPhone } from "@/lib/validators";
import {
  checkApiRateLimit,
  classifyApiTier,
  resetMemoryRateLimits,
} from "@/server/rate-limit";

function send(body: string, id = "aiims-patna") {
  return POST(
    new NextRequest(`http://localhost/api/facilities/${id}/reports`, {
      method: "POST",
      body,
    }),
    { params: Promise.resolve({ id }) },
  );
}

describe("normalizeIndianPhone", () => {
  it("accepts the ways people write Indian numbers", () => {
    const cases: Record<string, string> = {
      "98765 43210": "9876543210",
      "+91-98765-43210": "9876543210",
      "091 98765 43210": "9876543210",
      "09876543210": "9876543210",
      "(0522) 2256300": "05222256300",
      "011 26588500": "01126588500",
      "522 2256300": "05222256300",
      "9198765432": "9198765432",
      "1800 116 117": "1800116117",
    };
    for (const [typed, stored] of Object.entries(cases)) {
      expect(normalizeIndianPhone(typed), typed).toBe(stored);
    }
  });

  it("refuses helplines, short numbers and text", () => {
    for (const typed of ["108", "112", "2256300", "call me", "98765432101234", ""]) {
      expect(normalizeIndianPhone(typed), typed).toBeNull();
    }
  });
});

describe("POST /api/facilities/[id]/reports", () => {
  it("rejects bad input with a bilingual message", async () => {
    const bad = [
      "",
      "not json",
      JSON.stringify({ kind: "PHONE", phone: "108" }),
      JSON.stringify({ kind: "TYPE", facilityType: "AIIMS_TERTIARY" }),
      JSON.stringify({ kind: "OTHER", note: "  x " }),
      JSON.stringify({ kind: "OTHER", note: "x".repeat(501) }),
      JSON.stringify({ kind: "OTHER", note: "x".repeat(9000) }),
      JSON.stringify({ kind: "DELETE" }),
    ];
    for (const body of bad) {
      const res = await send(body);
      expect(res.status, body.slice(0, 40)).toBe(400);
      const json = await res.json();
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(json.error.messageHi).toBeTruthy();
    }
    expect((await send(JSON.stringify({ kind: "TYPE", facilityType: "TRUST" }), "a/b")).status).toBe(400);
  });

  it("never pretends to save a report when there is no database", async () => {
    const res = await send(JSON.stringify({ kind: "PHONE", phone: "9876543210" }));
    expect(res.status).toBe(503);
    expect((await res.json()).data).toBeNull();
  });

  it("drops fields it does not know", () => {
    expect(
      facilityReportBodySchema.parse({
        kind: "TYPE",
        facilityType: "PRIVATE",
        status: "APPROVED",
      }),
    ).toEqual({ kind: "TYPE", facilityType: "PRIVATE" });
  });

  it("has its own, much lower rate limit", async () => {
    resetMemoryRateLimits();
    const path = "/api/facilities/aiims-patna/reports";
    expect(classifyApiTier(path, "POST")).toBe("write");
    expect(classifyApiTier(path)).toBe("read_search");
    for (let i = 0; i < 10; i += 1) {
      expect((await checkApiRateLimit("1.2.3.4", "write")).allowed).toBe(true);
    }
    expect((await checkApiRateLimit("1.2.3.4", "write")).allowed).toBe(false);
    expect((await checkApiRateLimit("1.2.3.4", "read_search")).allowed).toBe(true);
    resetMemoryRateLimits();
  });
});
