import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { createRequestId, okResponse } from "@/lib/api-response";
import { redisPing } from "@/server/cache/redis";
import { canUseDemoFallback, pingDatabase } from "@/server/db/prisma";

export const dynamic = "force-dynamic";

const healthDataSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  demoModeEnabled: z.boolean(),
  db: z
    .object({
      ok: z.boolean(),
      latencyMs: z.number().int().nonnegative(),
      reason: z.string().optional(),
    })
    .optional(),
  redis: z
    .object({
      ok: z.boolean(),
      latencyMs: z.number().int().nonnegative(),
      reason: z.string().optional(),
    })
    .optional(),
  uptimeMs: z.number().int().nonnegative().optional(),
});

function sanitizeDbReason(reason: string | undefined): string | undefined {
  if (!reason) return undefined;
  if (reason === "DATABASE_UNCONFIGURED") return "DATABASE_UNCONFIGURED";
  if (reason === "DB_PING_TIMEOUT") return "DB_PING_TIMEOUT";
  return "DB_PING_FAILED";
}

function sanitizeRedisReason(reason: string | undefined): string | undefined {
  if (!reason) return undefined;
  if (reason === "REDIS_UNCONFIGURED") return "REDIS_UNCONFIGURED";
  if (reason === "REDIS_TIMEOUT") return "REDIS_TIMEOUT";
  return "REDIS_PING_FAILED";
}

function isAuthorizedDiagnostics(request?: NextRequest): boolean {
  const expected = process.env.HEALTH_CHECK_TOKEN?.trim();
  if (!expected || !request) return false;
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return false;
  const token = auth.slice(7).trim();
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const [dbRaw, redisRaw] = await Promise.all([
    pingDatabase(1500),
    redisPing(800),
  ]);

  const demoModeEnabled = canUseDemoFallback();
  const healthyOrDemo = dbRaw.ok || demoModeEnabled;
  const includeDiagnostics = isAuthorizedDiagnostics(request);

  const payload = healthDataSchema.parse(
    includeDiagnostics
      ? {
          status: healthyOrDemo && redisRaw.ok ? "ok" : "degraded",
          demoModeEnabled,
          db: {
            ok: dbRaw.ok,
            latencyMs: dbRaw.latencyMs,
            ...(dbRaw.reason ? { reason: sanitizeDbReason(dbRaw.reason) } : {}),
          },
          redis: {
            ok: redisRaw.ok,
            latencyMs: redisRaw.latencyMs,
            ...(redisRaw.reason
              ? { reason: sanitizeRedisReason(redisRaw.reason) }
              : {}),
          },
          uptimeMs: Math.max(0, Math.round(process.uptime() * 1000)),
        }
      : {
          status: healthyOrDemo && redisRaw.ok ? "ok" : "degraded",
          demoModeEnabled,
        },
  );

  return okResponse(
    payload,
    {
      requestId,
      source: dbRaw.ok ? "postgres" : demoModeEnabled ? "demo" : "postgres",
      degraded: !dbRaw.ok || !redisRaw.ok,
    },
    {
      status: healthyOrDemo ? 200 : 503,
      headers: includeDiagnostics
        ? { "Cache-Control": "no-store" }
        : { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" },
    },
  );
}
