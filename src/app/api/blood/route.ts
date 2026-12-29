import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  searchParamsToRecord,
  zodFieldErrors,
} from "@/lib/api-response";
import { bloodQuerySchema } from "@/lib/validators";
import { searchBloodStock } from "@/server/repositories/bloodRepo";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const parsed = bloodQuerySchema.safeParse(
    searchParamsToRecord(request.nextUrl.searchParams),
  );

  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Invalid blood availability query parameters.",
      400,
      {
        requestId,
        details: zodFieldErrors(parsed.error),
      },
    );
  }

  try {
    const result = await searchBloodStock(parsed.data, requestId);
    return okResponse(result.data, {
      requestId,
      source: result.source,
      degraded: result.degraded,
      fallbackReason: result.fallbackReason,
      cacheTtlSeconds: result.cacheTtlSeconds,
      lastSyncedAt: result.lastSyncedAt,
      pagination: result.pagination,
    });
  } catch (error) {
    if (error instanceof DatabaseUnavailableError) {
      return errorResponse(
        "DATABASE_UNAVAILABLE",
        "Blood stock service is temporarily unavailable. Call 104 or a nearby blood centre directly.",
        503,
        { requestId, lang: parsed.data.lang },
      );
    }
    console.error("[api/blood] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Unable to load blood availability right now.",
      500,
      { requestId, lang: parsed.data.lang },
    );
  }
}
