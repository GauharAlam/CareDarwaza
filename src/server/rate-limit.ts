import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitTier = "health" | "read_light" | "read_search" | "write";

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
  backend: "upstash" | "memory";
}

const TIER_CONFIG: Record<RateLimitTier, { limit: number; windowMs: number }> = {
  health: { limit: 30, windowMs: 60_000 },
  read_light: { limit: 90, windowMs: 60_000 },
  read_search: { limit: 60, windowMs: 60_000 },
  // Many phones share one address on Indian mobile networks, so not too low.
  write: { limit: 10, windowMs: 600_000 },
};

const MAX_MEMORY_KEYS = 5_000;
const memoryBuckets = new Map<string, number[]>();

const limiterCache = new Map<RateLimitTier, Ratelimit>();
let cachedRedisUrl: string | null = null;
let cachedRedisToken: string | null = null;
let cachedRedisClient: Redis | null = null;

function getEdgeRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() || "";
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || "";
  if (!url || !token) return null;

  if (cachedRedisClient && cachedRedisUrl === url && cachedRedisToken === token) {
    return cachedRedisClient;
  }
  cachedRedisUrl = url;
  cachedRedisToken = token;
  cachedRedisClient = new Redis({ url, token });
  limiterCache.clear();
  return cachedRedisClient;
}

function getUpstashLimiter(tier: RateLimitTier): Ratelimit | null {
  const redis = getEdgeRedis();
  if (!redis) return null;
  const existing = limiterCache.get(tier);
  if (existing) return existing;

  const cfg = TIER_CONFIG[tier];
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(cfg.limit, `${cfg.windowMs} ms`),
    prefix: `cd:rl:${tier}`,
    analytics: false,
  });
  limiterCache.set(tier, limiter);
  return limiter;
}

function checkMemoryRateLimit(
  identifier: string,
  tier: RateLimitTier,
): RateLimitDecision {
  const { limit, windowMs } = TIER_CONFIG[tier];
  const now = Date.now();
  const key = `${tier}:${identifier}`;

  if (memoryBuckets.size >= MAX_MEMORY_KEYS && !memoryBuckets.has(key)) {
    // Evict expired buckets first, then oldest inserted key if still full
    for (const [k, stamps] of memoryBuckets.entries()) {
      const fresh = stamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        memoryBuckets.delete(k);
      } else {
        memoryBuckets.set(k, fresh);
      }
    }
    if (memoryBuckets.size >= MAX_MEMORY_KEYS) {
      const oldestKey = memoryBuckets.keys().next().value;
      if (oldestKey !== undefined) memoryBuckets.delete(oldestKey);
    }
  }

  const prev = memoryBuckets.get(key) ?? [];
  const active = prev.filter((ts) => now - ts < windowMs);

  if (active.length >= limit) {
    const oldest = active[0] ?? now;
    const resetAtMs = oldest + windowMs;
    memoryBuckets.set(key, active);
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAtMs,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - now) / 1000)),
      backend: "memory",
    };
  }

  active.push(now);
  memoryBuckets.set(key, active);
  const resetAtMs = (active[0] ?? now) + windowMs;
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - active.length),
    resetAtMs,
    retryAfterSeconds: 0,
    backend: "memory",
  };
}

export function classifyApiTier(
  pathname: string,
  method = "GET",
): RateLimitTier {
  if (method === "POST") return "write";
  if (pathname === "/api/health") return "health";
  if (
    pathname === "/api/map/grid" ||
    pathname === "/api/locations" ||
    pathname === "/api/stats/summary"
  ) {
    return "read_light";
  }
  return "read_search";
}

/**
 * Extracts a client IP safely without blindly trusting leftmost spoofed XFF entries.
 */
export function extractClientIp(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && /^[a-fA-F0-9:.]{3,45}$/.test(realIp)) {
    return realIp;
  }
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp && /^[a-fA-F0-9:.]{3,45}$/.test(cfIp)) {
    return cfIp;
  }
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^[a-fA-F0-9:.]{3,45}$/.test(s));
    if (parts.length > 0) {
      // Rightmost hop is appended by the nearest trusted proxy
      return parts[parts.length - 1] ?? "unknown-client";
    }
  }
  return "local-client";
}

export async function checkApiRateLimit(
  identifier: string,
  tier: RateLimitTier,
): Promise<RateLimitDecision> {
  const upstash = getUpstashLimiter(tier);
  if (!upstash) {
    return checkMemoryRateLimit(identifier, tier);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await Promise.race([
      upstash.limit(identifier),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("RL_TIMEOUT")), 600);
      }),
    ]);
    const now = Date.now();
    return {
      allowed: res.success,
      limit: res.limit,
      remaining: Math.max(0, res.remaining),
      resetAtMs: res.reset,
      retryAfterSeconds: res.success
        ? 0
        : Math.max(1, Math.ceil((res.reset - now) / 1000)),
      backend: "upstash",
    };
  } catch {
    // Graceful degradation: fall back to bounded in-memory sliding window
    return checkMemoryRateLimit(identifier, tier);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function resetMemoryRateLimits(): void {
  memoryBuckets.clear();
}
