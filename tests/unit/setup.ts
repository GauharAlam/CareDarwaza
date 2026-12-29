import { afterEach } from "vitest";
import { resetServerEnvCache } from "@/lib/env";

// Guarantee isolated deterministic env defaults for Vitest
process.env.ALLOW_DEMO_DATASET = "true";
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.GOV_BLOOD_API_URL;
delete process.env.NMC_API_URL;
delete process.env.DATABASE_URL;
delete process.env.DIRECT_URL;
resetServerEnvCache();

afterEach(() => {
  resetServerEnvCache();
});
