import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  searchParamsToRecord,
  zodFieldErrors,
} from "@/lib/api-response";
import { doctorsQuerySchema } from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { searchDoctors } from "@/server/repositories/doctorsRepo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const parsed = doctorsQuerySchema.safeParse(
    searchParamsToRecord(request.nextUrl.searchParams),
  );

  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Invalid doctor lookup query parameters.",
      400,
      {
        requestId,
        details: zodFieldErrors(parsed.error),
      },
    );
  }

  try {
    const result = await searchDoctors(parsed.data, requestId);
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
        "Doctor verification registry is temporarily unavailable.",
        503,
        { requestId, lang: parsed.data.lang },
      );
    }
    console.error("[api/doctors] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Unable to search doctors right now.",
      500,
      { requestId, lang: parsed.data.lang },
    );
  }
}
