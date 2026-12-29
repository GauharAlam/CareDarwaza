import { beforeEach, describe, expect, it } from "vitest";
import { escapeCsvField } from "../../scripts/etl/csv-utils";
import { searchParamsToRecord } from "@/lib/api-response";
import { escapeLikePattern } from "@/lib/sql-utils";
import {
  safeJsonLdStringify,
  toSafeHttpUrl,
  toSafeTelHref,
} from "@/lib/url-safety";
import { bloodQuerySchema, facilitiesQuerySchema } from "@/lib/validators";
import {
  checkApiRateLimit,
  classifyApiTier,
  extractClientIp,
  resetMemoryRateLimits,
} from "@/server/rate-limit";

describe("Security hardening — URL, tel, JSON-LD, LIKE & CSV defenses", () => {
  it("blocks javascript:, data:, and vbscript: URLs while allowing http/https", () => {
    expect(toSafeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(toSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(toSafeHttpUrl("vbscript:msgbox(1)")).toBeNull();
    expect(toSafeHttpUrl("https://www.aiims.edu")).toBe("https://www.aiims.edu/");
    expect(toSafeHttpUrl("http://mohfw.gov.in")).toBe("http://mohfw.gov.in/");
  });

  it("sanitizes tel: links and strips USSD/DTMF characters", () => {
    expect(toSafeTelHref("+91-11-26588500")).toBe("tel:+91-11-26588500");
    expect(toSafeTelHref("108")).toBe("tel:108");
    expect(toSafeTelHref("108;ext=999#")).toBe("tel:108999");
    expect(toSafeTelHref("javascript:alert(1)")).toBeNull();
  });

  it("escapes <, >, U+2028, and U+2029 in JSON-LD output", () => {
    const out = safeJsonLdStringify({ name: "</script>\u2028\u2029" });
    expect(out).not.toContain("<");
    expect(out).not.toContain(">");
    expect(out).toContain("\\u003c/script\\u003e");
    expect(out).toContain("\\u2028");
    expect(out).toContain("\\u2029");
  });

  it("escapes LIKE metacharacters and neutralizes CSV formula injection", () => {
    expect(escapeLikePattern("100%_test\\name")).toBe("100\\%\\_test\\\\name");
    expect(escapeCsvField("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvField("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvField("AIIMS, New Delhi")).toBe('"AIIMS, New Delhi"');
  });

  it("rejects control/null bytes in search queries and preserves default boolean on empty string", () => {
    expect(facilitiesQuerySchema.safeParse({ q: "AIIMS\u0000Patna" }).success).toBe(false);
    expect(bloodQuerySchema.parse({ inStockOnly: "" }).inStockOnly).toBe(true);

    const sp = new URLSearchParams("filters=emergency&filters=icu&q=first&q=last");
    expect(searchParamsToRecord(sp)).toEqual({
      filters: "emergency,icu",
      q: "last",
    });
  });
});

describe("API rate limiting — sliding window & IP extraction", () => {
  beforeEach(() => {
    resetMemoryRateLimits();
  });

  it("classifies API routes and prefers x-real-ip over spoofable leftmost XFF", () => {
    expect(classifyApiTier("/api/health")).toBe("health");
    expect(classifyApiTier("/api/map/grid")).toBe("read_light");
    expect(classifyApiTier("/api/facilities")).toBe("read_search");

    const h1 = new Headers({
      "x-real-ip": "203.0.113.9",
      "x-forwarded-for": "1.2.3.4, 198.51.100.2",
    });
    expect(extractClientIp(h1)).toBe("203.0.113.9");

    const h2 = new Headers({
      "x-forwarded-for": "1.2.3.4, 198.51.100.7",
    });
    expect(extractClientIp(h2)).toBe("198.51.100.7");
  });

  it("enforces sliding window cap using bounded in-memory fallback", async () => {
    const ip = "203.0.113.42";
    for (let i = 0; i < 30; i += 1) {
      const ok = await checkApiRateLimit(ip, "health");
      expect(ok.allowed).toBe(true);
      expect(ok.backend).toBe("memory");
    }
    const blocked = await checkApiRateLimit(ip, "health");
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
