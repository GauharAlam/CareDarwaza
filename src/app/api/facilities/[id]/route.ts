import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  zodFieldErrors,
} from "@/lib/api-response";
import { facilityIdParamSchema, langSchema } from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { findFacilityDetail } from "@/server/repositories/facilitiesRepo";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const rawParams = await context.params;
  const parsedParams = facilityIdParamSchema.safeParse(rawParams);

  const rawLang = request.nextUrl.searchParams.get("lang") ?? undefined;
  const parsedLang = langSchema.safeParse(rawLang);
  const lang = parsedLang.success ? parsedLang.data : "en";

  if (!parsedParams.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      "Invalid facility ID or slug.",
      400,
      {
        requestId,
        details: zodFieldErrors(parsedParams.error),
        lang,
      },
    );
  }

  try {
    const result = await findFacilityDetail(parsedParams.data.id);
    if (!result.data) {
      return errorResponse(
        "NOT_FOUND",
        "Facility not found.",
        404,
        {
          requestId,
          source: result.source,
          messageHi: "यह अस्पताल या स्वास्थ्य केंद्र नहीं मिला।",
          lang,
        },
      );
    }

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
        "Facilities database is temporarily unavailable. Please try again shortly.",
        503,
        { requestId, lang },
      );
    }
    console.error("[api/facilities/[id]] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Unable to load facility details right now.",
      500,
      { requestId, lang },
    );
  }
}
