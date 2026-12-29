import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  searchParamsToRecord,
  zodFieldErrors,
} from "@/lib/api-response";
import { locationsQuerySchema } from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { getLocations } from "@/server/repositories/statsRepo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const parsed = locationsQuerySchema.safeParse(
    searchParamsToRecord(request.nextUrl.searchParams),
  );

  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Invalid location query parameters.",
      400,
      {
        requestId,
        details: zodFieldErrors(parsed.error),
      },
    );
  }

  try {
    const result = await getLocations(parsed.data);
    return okResponse(result.data, {
      requestId,
      source: result.source,
      degraded: result.degraded,
      fallbackReason: result.fallbackReason,
      cacheTtlSeconds: result.cacheTtlSeconds,
    });
  } catch (error) {
    if (error instanceof DatabaseUnavailableError) {
      return errorResponse(
        "DATABASE_UNAVAILABLE",
        "Location directory is temporarily unavailable.",
        503,
        { requestId, lang: parsed.data.lang },
      );
    }
    console.error("[api/locations] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Unable to load states and districts right now.",
      500,
      { requestId, lang: parsed.data.lang },
    );
  }
}
