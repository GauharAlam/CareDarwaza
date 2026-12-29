import { Redis } from "@upstash/redis";
import { getServerEnv, isRedisConfigured } from "@/lib/env";
import type { FallbackReason } from "@/lib/validators";

const globalForRedis = globalThis as unknown as {
  __careDarwazaRedis?: Redis;
};

function getRedisClient(): Redis | null {
  const env = getServerEnv();
  if (!isRedisConfigured(env)) return null;

  if (!globalForRedis.__careDarwazaRedis) {
    globalForRedis.__careDarwazaRedis = new Redis({
      url: env.UPSTASH_REDIS_REST_URL!,
      token: env.UPSTASH_REDIS_REST_TOKEN!,
    });
  }
  return globalForRedis.__careDarwazaRedis;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("REDIS_TIMEOUT")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface CacheReadResult<T> {
  hit: boolean;
  value: T | null;
  fallbackReason?: FallbackReason;
}

export async function redisGetJson<T>(key: string): Promise<CacheReadResult<T>> {
  const client = getRedisClient();
  if (!client) {
    return { hit: false, value: null };
  }
  const { REDIS_TIMEOUT_MS } = getServerEnv();
  try {
    const raw = await withTimeout(client.get<T>(key), REDIS_TIMEOUT_MS);
    if (raw === null || raw === undefined) {
      return { hit: false, value: null };
    }
    return { hit: true, value: raw };
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === "REDIS_TIMEOUT";
    return {
      hit: false,
      value: null,
      fallbackReason: isTimeout ? "REDIS_TIMEOUT" : "REDIS_ERROR",
    };
  }
}

export async function redisSetJson<T>(
  key: string,
  value: T,
  ttlSeconds: number,
): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  const { REDIS_TIMEOUT_MS } = getServerEnv();
  try {
    await withTimeout(
      client.set(key, value, { ex: Math.max(1, Math.floor(ttlSeconds)) }),
      REDIS_TIMEOUT_MS,
    );
  } catch {
    // Best-effort cache write — never fail the API request
  }
}

export async function redisPing(timeoutMs = 800): Promise<{
  ok: boolean;
  latencyMs: number;
  reason?: string;
}> {
  const client = getRedisClient();
  if (!client) {
    return { ok: false, latencyMs: 0, reason: "REDIS_UNCONFIGURED" };
  }
  const start = Date.now();
  try {
    await withTimeout(client.ping(), timeoutMs);
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      reason: err instanceof Error ? err.message : "REDIS_PING_FAILED",
    };
  }
}
