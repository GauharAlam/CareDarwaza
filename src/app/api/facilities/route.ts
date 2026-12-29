import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  searchParamsToRecord,
  zodFieldErrors,
} from "@/lib/api-response";
import { facilitiesQuerySchema } from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { searchFacilities } from "@/server/repositories/facilitiesRepo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const parsed = facilitiesQuerySchema.safeParse(
    searchParamsToRecord(request.nextUrl.searchParams),
  );

  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Invalid facility search parameters.",
      400,
      {
        requestId,
        details: zodFieldErrors(parsed.error),
      },
    );
  }

  try {
    const result = await searchFacilities(parsed.data);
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
        "Facilities database is temporarily unavailable. Please try again shortly.",
        503,
        { requestId, lang: parsed.data.lang },
      );
    }
    console.error("[api/facilities] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Unable to load facilities right now.",
      500,
      { requestId, lang: parsed.data.lang },
    );
  }
}
