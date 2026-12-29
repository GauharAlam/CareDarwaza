import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { createRequestId, errorResponse, okResponse } from "@/lib/api-response";
import { bloodQuerySchema, type BloodStockItem } from "@/lib/validators";
import { redisSetJson } from "@/server/cache/redis";
import { canUseDemoFallback, getPrismaClient } from "@/server/db/prisma";
import { getBloodStockProvider } from "@/server/providers/bloodStockProvider";

export const dynamic = "force-dynamic";

const syncResultSchema = z.object({
  status: z.enum(["synced", "skipped_unconfigured", "fallback_snapshot"]),
  fetchedCount: z.number().int().nonnegative(),
  upsertedCount: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  lastSyncedAt: z.string().datetime(),
});

function verifyBearerCronSecret(request: NextRequest): "ok" | "missing_env" | "unauthorized" {
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured) return "missing_env";

  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return "unauthorized";

  const provided = authHeader.slice(7).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return "unauthorized";

  return crypto.timingSafeEqual(a, b) ? "ok" : "unauthorized";
}

async function upsertBloodStocksToPostgres(
  items: ReadonlyArray<BloodStockItem>,
): Promise<number> {
  const prisma = getPrismaClient();
  if (!prisma || items.length === 0) return 0;

  let upserted = 0;
  const BATCH_SIZE = 200;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    const values = batch.map(
      (item) => Prisma.sql`(
        ${item.inventoryId},
        ${item.bloodCentreId},
        ${item.bloodGroup}::"BloodGroup",
        ${item.component}::"BloodComponent",
        ${item.componentSubtype},
        ${item.unitsAvailable},
        ${item.status}::"StockStatus",
        ${item.source},
        ${new Date(item.lastUpdatedAt)}
      )`,
    );

    const affected = await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "blood_stock" (
        "id", "blood_centre_id", "blood_group", "component",
        "component_subtype", "units_available", "status",
        "source", "last_updated_at"
      )
      VALUES ${Prisma.join(values)}
      ON CONFLICT ("blood_centre_id", "blood_group", "component") DO UPDATE SET
        "component_subtype" = EXCLUDED."component_subtype",
        "units_available" = EXCLUDED."units_available",
        "status" = EXCLUDED."status",
        "source" = EXCLUDED."source",
        "last_updated_at" = EXCLUDED."last_updated_at"
    `);
    upserted += Number(affected);
  }

  return upserted;
}

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const authStatus = verifyBearerCronSecret(request);

  if (authStatus === "missing_env") {
    return errorResponse(
      "INTERNAL_ERROR",
      "Cron endpoint is not configured (CRON_SECRET missing).",
      503,
      {
        requestId,
        messageHi: "क्रॉन सिंक सेवा कॉन्फ़िगर नहीं है।",
      },
    );
  }

  if (authStatus === "unauthorized") {
    return errorResponse(
      "VALIDATION_ERROR",
      "Unauthorized cron invocation.",
      401,
      {
        requestId,
        messageHi: "अनधिकृत क्रॉन अनुरोध।",
      },
    );
  }

  const startedAt = Date.now();
  const syncTimestamp = new Date().toISOString();
  const provider = getBloodStockProvider();
  const query = bloodQuerySchema.parse({
    inStockOnly: false,
    page: 1,
    limit: 50,
    lang: "en",
  });

  try {
    const providerResult = await provider.fetchBloodStock(query, {
      signal: AbortSignal.timeout(10_000),
      requestId,
    });

    let upsertedCount = 0;
    let status: z.infer<typeof syncResultSchema>["status"] = "fallback_snapshot";

    if (providerResult.source === "eraktkosh" && !providerResult.degraded) {
      upsertedCount = await upsertBloodStocksToPostgres(providerResult.data);
      status = "synced";
    } else if (!process.env.GOV_BLOOD_API_URL?.trim()) {
      status = "skipped_unconfigured";
    }

    // Record last cron heartbeat in Redis (best-effort)
    await redisSetJson(
      "cd:v1:cron:blood_last_sync",
      {
        lastSyncedAt: syncTimestamp,
        status,
        fetchedCount: providerResult.data.length,
        upsertedCount,
        source: providerResult.source,
      },
      7200,
    );

    const payload = syncResultSchema.parse({
      status,
      fetchedCount: providerResult.data.length,
      upsertedCount,
      durationMs: Math.max(0, Date.now() - startedAt),
      lastSyncedAt: syncTimestamp,
    });

    return okResponse(payload, {
      requestId,
      source: providerResult.source,
      degraded: providerResult.degraded,
      fallbackReason: providerResult.fallbackReason,
      lastSyncedAt: syncTimestamp,
    });
  } catch (err) {
    const errName = err instanceof Error ? err.name : "UnknownError";
    console.error(
      JSON.stringify({
        event: "cron_sync_blood_stock_failed",
        requestId,
        errorName: errName,
      }),
    );

    if (canUseDemoFallback()) {
      return okResponse(
        syncResultSchema.parse({
          status: "fallback_snapshot",
          fetchedCount: 0,
          upsertedCount: 0,
          durationMs: Math.max(0, Date.now() - startedAt),
          lastSyncedAt: syncTimestamp,
        }),
        {
          requestId,
          source: "demo",
          degraded: true,
          fallbackReason: "PROVIDER_ERROR",
          lastSyncedAt: syncTimestamp,
        },
      );
    }

    return errorResponse(
      "DATABASE_UNAVAILABLE",
      "Blood stock sync failed temporarily.",
      503,
      { requestId },
    );
  }
}
