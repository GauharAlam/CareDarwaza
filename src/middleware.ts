import { NextResponse, type NextRequest } from "next/server";
import {
  checkApiRateLimit,
  classifyApiTier,
  extractClientIp,
} from "@/server/rate-limit";

export const config = {
  matcher: ["/api/:path*"],
};

export async function middleware(request: NextRequest) {
  const ip = extractClientIp(request.headers);
  const tier = classifyApiTier(request.nextUrl.pathname, request.method);
  const decision = await checkApiRateLimit(ip, tier);

  if (!decision.allowed) {
    const requestId = `req_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
    return NextResponse.json(
      {
        data: null,
        meta: {
          requestId,
          timestamp: new Date().toISOString(),
          source: decision.backend === "upstash" ? "redis" : "postgres",
          degraded: decision.backend === "memory",
        },
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests. Please wait before trying again.",
          messageHi: "बहुत अधिक अनुरोध। कृपया थोड़ी देर बाद प्रयास करें।",
        },
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(decision.retryAfterSeconds),
          "X-Request-Id": requestId,
          "X-RateLimit-Limit": String(decision.limit),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Math.ceil(decision.resetAtMs / 1000)),
          "X-RateLimit-Backend": decision.backend,
        },
      },
    );
  }

  const response = NextResponse.next();
  response.headers.set("X-RateLimit-Limit", String(decision.limit));
  response.headers.set("X-RateLimit-Remaining", String(decision.remaining));
  response.headers.set(
    "X-RateLimit-Reset",
    String(Math.ceil(decision.resetAtMs / 1000)),
  );
  return response;
}
