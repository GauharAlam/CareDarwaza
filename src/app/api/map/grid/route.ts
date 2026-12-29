import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  searchParamsToRecord,
  zodFieldErrors,
} from "@/lib/api-response";
import { mapGridDataSchema, mapGridQuerySchema } from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { getMapGrid } from "@/server/repositories/mapGridRepo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const parsed = mapGridQuerySchema.safeParse(
    searchParamsToRecord(request.nextUrl.searchParams),
  );

  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Invalid map grid parameters.",
      400,
      {
        requestId,
        details: zodFieldErrors(parsed.error),
      },
    );
  }

  try {
    const result = await getMapGrid(parsed.data);
    // Strict contract guarantee: zero raw hospital rows can ever leave this route.
    const strictPayload = mapGridDataSchema.strict().parse(result.data);
    return okResponse(strictPayload, {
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
        "Map grid data is temporarily unavailable.",
        503,
        { requestId, lang: parsed.data.lang },
      );
    }
    console.error("[api/map/grid] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Unable to load map grid cells right now.",
      500,
      { requestId, lang: parsed.data.lang },
    );
  }
}
