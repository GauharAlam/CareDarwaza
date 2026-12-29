import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import { bloodQuerySchema, doctorsQuerySchema } from "@/lib/validators";
import { ERaktKoshAdapter } from "@/server/providers/bloodStockProvider";
import { NmcApiAdapter } from "@/server/providers/doctorVerificationProvider";

const mockRedisGet = vi.fn<() => Promise<unknown>>();
const mockRedisSet = vi.fn<() => Promise<unknown>>();
const mockRedisPing = vi.fn<() => Promise<string>>();

vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    get() {
      return mockRedisGet();
    }
    set() {
      return mockRedisSet();
    }
    ping() {
      return mockRedisPing();
    }
  },
}));

describe("Redis cache timeout & error graceful degradation", () => {
  beforeEach(() => {
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-redis.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";
    process.env.REDIS_TIMEOUT_MS = "100";
    resetServerEnvCache();
  });

  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.REDIS_TIMEOUT_MS = "800";
    vi.clearAllMocks();
    resetServerEnvCache();
  });

  it("returns REDIS_TIMEOUT when Upstash GET hangs past budget and never throws on SET", async () => {
    mockRedisGet.mockImplementation(() => new Promise(() => {}));
    mockRedisSet.mockRejectedValue(new Error("Connection reset"));

    const { redisGetJson, redisSetJson } = await import("@/server/cache/redis");
    const result = await redisGetJson("cd:v1:stats:summary");
    expect(result.hit).toBe(false);
    expect(result.value).toBeNull();
    expect(result.fallbackReason).toBe("REDIS_TIMEOUT");

    await expect(redisSetJson("cd:v1:stats:summary", { ok: true }, 60)).resolves.toBeUndefined();
  });

  it("returns REDIS_ERROR when Upstash throws immediately", async () => {
    mockRedisGet.mockRejectedValue(new Error("ECONNREFUSED"));
    const { redisGetJson } = await import("@/server/cache/redis");
    const result = await redisGetJson("cd:v1:grid:test");
    expect(result.hit).toBe(false);
    expect(result.fallbackReason).toBe("REDIS_ERROR");
  });
});

describe("Provider graceful fallback — ERaktKoshAdapter & NmcApiAdapter", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.ALLOW_DEMO_DATASET = "true";
    process.env.GOV_API_TIMEOUT_MS = "200";
    resetServerEnvCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.GOV_BLOOD_API_URL;
    delete process.env.GOV_BLOOD_API_KEY;
    delete process.env.NMC_API_URL;
    delete process.env.NMC_API_KEY;
    process.env.GOV_API_TIMEOUT_MS = "1500";
    resetServerEnvCache();
  });

  it("ERaktKoshAdapter falls back cleanly when unconfigured", async () => {
    const adapter = new ERaktKoshAdapter();
    const query = bloodQuerySchema.parse({ group: "O+", inStockOnly: true });
    const result = await adapter.fetchBloodStock(query, {
      signal: new AbortController().signal,
      requestId: "req_test_1",
    });

    expect(result.degraded).toBe(true);
    expect(result.fallbackReason).toBe("PROVIDER_UNCONFIGURED");
    expect(result.source).toBe("demo");
    expect(result.data.length).toBeGreaterThan(0);
  });

  it("ERaktKoshAdapter normalizes valid FFP/O- upstream payloads", async () => {
    process.env.GOV_BLOOD_API_URL = "https://eraktkosh.example.gov.in/api/stock";
    resetServerEnvCache();

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          records: [
            {
              bloodCentreId: "bc_live_1",
              name: "Live Red Cross Delhi",
              city: "New Delhi",
              district: "Central Delhi",
              state: "Delhi",
              pincode: "110001",
              phone: "+91-11-23711551",
              latitude: 28.6219,
              longitude: 77.209,
              bloodGroup: "O-",
              component: "FFP",
              unitsAvailable: 12,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const adapter = new ERaktKoshAdapter();
    const query = bloodQuerySchema.parse({ group: "O-", component: "PLASMA" });
    const result = await adapter.fetchBloodStock(query, {
      signal: new AbortController().signal,
      requestId: "req_test_2",
    });

    expect(result.degraded).toBe(false);
    expect(result.source).toBe("eraktkosh");
    expect(result.data[0]?.bloodGroup).toBe("O_NEG");
    expect(result.data[0]?.component).toBe("PLASMA");
    expect(result.data[0]?.unitsAvailable).toBe(12);
  });

  it("ERaktKoshAdapter degrades to fallback on HTTP 500 and timeout", async () => {
    process.env.GOV_BLOOD_API_URL = "https://eraktkosh.example.gov.in/api/stock";
    resetServerEnvCache();

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response("Upstream error", { status: 500 }),
    ) as unknown as typeof fetch;

    const adapter = new ERaktKoshAdapter();
    const query = bloodQuerySchema.parse({ inStockOnly: true });
    const errRes = await adapter.fetchBloodStock(query, {
      signal: new AbortController().signal,
      requestId: "req_test_500",
    });
    expect(errRes.degraded).toBe(true);
    expect(errRes.fallbackReason).toBe("PROVIDER_ERROR");
    expect(errRes.data.length).toBeGreaterThan(0);

    globalThis.fetch = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    ) as unknown as typeof fetch;

    const timeoutRes = await adapter.fetchBloodStock(query, {
      signal: new AbortController().signal,
      requestId: "req_test_timeout",
    });
    expect(timeoutRes.degraded).toBe(true);
    expect(timeoutRes.fallbackReason).toBe("PROVIDER_TIMEOUT");
  });

  it("NmcApiAdapter degrades cleanly on bad schema / error and returns valid match when upstream succeeds", async () => {
    process.env.NMC_API_URL = "https://nmc.example.gov.in/api/doctors";
    resetServerEnvCache();

    // Invalid schema from upstream -> graceful fallback
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ garbage: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const adapter = new NmcApiAdapter();
    const query = doctorsQuerySchema.parse({ verifiedOnly: true });
    const badSchemaRes = await adapter.searchDoctors(query, {
      signal: new AbortController().signal,
      requestId: "req_doc_bad",
    });
    expect(badSchemaRes.degraded).toBe(true);
    expect(badSchemaRes.fallbackReason).toBe("PROVIDER_ERROR");
    expect(badSchemaRes.data.length).toBeGreaterThan(0);

    // Valid upstream response resets circuit breaker & omits any private HPR ID
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              registrationNumber: "DMC-77777",
              councilCode: "DMC",
              fullName: "Dr. Kavita Rao",
              specialty: "Cardiology",
              qualifications: ["MBBS", "DM"],
              verificationStatus: "VERIFIED",
              hprLinked: true,
              city: "New Delhi",
              district: "New Delhi",
              state: "Delhi",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const verifyRes = await adapter.verifyRegistration("DMC-77777", "DMC", {
      signal: new AbortController().signal,
      requestId: "req_doc_ok",
    });
    expect(verifyRes.degraded).toBe(false);
    expect(verifyRes.source).toBe("nmc");
    expect(verifyRes.data?.registrationNumber).toBe("DMC-77777");
    expect("hprIdPublic" in (verifyRes.data ?? {})).toBe(false);
  });
});
