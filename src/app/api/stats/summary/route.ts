import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  searchParamsToRecord,
  zodFieldErrors,
} from "@/lib/api-response";
import { statsSummaryQuerySchema } from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { getStatsSummary } from "@/server/repositories/statsRepo";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  const parsed = statsSummaryQuerySchema.safeParse(
    searchParamsToRecord(request.nextUrl.searchParams),
  );

  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Invalid stats summary parameters.",
      400,
      {
        requestId,
        details: zodFieldErrors(parsed.error),
      },
    );
  }

  try {
    const result = await getStatsSummary();
    return okResponse(result.data, {
      requestId,
      source: result.source,
      degraded: result.degraded,
      fallbackReason: result.fallbackReason,
      cacheTtlSeconds: result.cacheTtlSeconds,
      lastSyncedAt: result.lastSyncedAt,
    });
  } catch (error) {
    if (error instanceof DatabaseUnavailableError) {
      return errorResponse(
        "DATABASE_UNAVAILABLE",
        "Summary metrics are temporarily unavailable.",
        503,
        { requestId, lang: parsed.data.lang },
      );
    }
    console.error("[api/stats/summary] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Unable to load summary metrics right now.",
      500,
      { requestId, lang: parsed.data.lang },
    );
  }
}
