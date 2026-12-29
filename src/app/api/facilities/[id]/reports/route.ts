import type { NextRequest } from "next/server";
import {
  createRequestId,
  errorResponse,
  okResponse,
  zodFieldErrors,
} from "@/lib/api-response";
import {
  facilityIdParamSchema,
  facilityReportBodySchema,
} from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { createFacilityReport } from "@/server/repositories/reportsRepo";

export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 4_000;

async function readJsonBody(request: NextRequest): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const params = facilityIdParamSchema.safeParse(await context.params);
  const body = facilityReportBodySchema.safeParse(await readJsonBody(request));

  if (!params.success || !body.success) {
    const failed = params.success ? body.error : params.error;
    return errorResponse(
      "VALIDATION_ERROR",
      "Please check what you entered and try again.",
      400,
      {
        requestId,
        messageHi: "कृपया भरी गई जानकारी जाँचकर फिर भेजें।",
        details: failed ? zodFieldErrors(failed) : undefined,
      },
    );
  }

  try {
    const result = await createFacilityReport(params.data.id, body.data);
    if (result === "not_found") {
      return errorResponse("NOT_FOUND", "Facility not found.", 404, {
        requestId,
        messageHi: "यह अस्पताल या स्वास्थ्य केंद्र नहीं मिला।",
      });
    }
    if (result === "too_many_pending") {
      return errorResponse(
        "RATE_LIMITED",
        "We already have several reports for this hospital and will check them soon.",
        429,
        {
          requestId,
          messageHi:
            "इस अस्पताल के लिए हमें पहले ही कई सूचनाएँ मिली हैं। हम जल्द जाँच करेंगे।",
        },
      );
    }
    return okResponse(
      { received: true as const },
      { requestId, source: "postgres" },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof DatabaseUnavailableError) {
      return errorResponse(
        "DATABASE_UNAVAILABLE",
        "Your report could not be saved right now. Please try again later.",
        503,
        {
          requestId,
          messageHi:
            "आपकी सूचना अभी सेव नहीं हो सकी। कृपया थोड़ी देर बाद प्रयास करें।",
        },
      );
    }
    console.error("[api/facilities/[id]/reports] unexpected error", {
      requestId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return errorResponse(
      "INTERNAL_ERROR",
      "Your report could not be saved right now. Please try again later.",
      500,
      {
        requestId,
        messageHi:
          "आपकी सूचना अभी सेव नहीं हो सकी। कृपया थोड़ी देर बाद प्रयास करें।",
      },
    );
  }
}
