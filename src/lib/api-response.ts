import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import type {
  ApiError,
  ApiErrorCode,
  ApiMeta,
  DataSource,
  FallbackReason,
  Lang,
  PaginationMeta,
} from "@/lib/validators";

export interface ApiResponse<T> {
  data: T | null;
  meta: ApiMeta;
  error: ApiError | null;
}

export function createRequestId(): string {
  return `req_${crypto.randomBytes(8).toString("hex")}`;
}

export interface MetaOptions {
  requestId?: string;
  source: DataSource;
  degraded?: boolean;
  fallbackReason?: FallbackReason;
  cacheTtlSeconds?: number;
  lastSyncedAt?: string | null;
  pagination?: PaginationMeta;
}

export function buildMeta(opts: MetaOptions): ApiMeta {
  const meta: ApiMeta = {
    requestId: opts.requestId ?? createRequestId(),
    timestamp: new Date().toISOString(),
    source: opts.source,
    degraded: opts.degraded ?? false,
  };
  if (opts.fallbackReason) meta.fallbackReason = opts.fallbackReason;
  if (opts.cacheTtlSeconds !== undefined) {
    meta.cacheTtlSeconds = opts.cacheTtlSeconds;
  }
  if (opts.lastSyncedAt !== undefined) meta.lastSyncedAt = opts.lastSyncedAt;
  if (opts.pagination) meta.pagination = opts.pagination;
  return meta;
}

export function okResponse<T>(
  data: T,
  metaOpts: MetaOptions,
  init?: { status?: number; headers?: HeadersInit },
): NextResponse<ApiResponse<T>> {
  const meta = buildMeta(metaOpts);
  const headers = new Headers(init?.headers);
  headers.set("X-Request-Id", meta.requestId);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }
  return NextResponse.json(
    { data, meta, error: null },
    { status: init?.status ?? 200, headers },
  );
}

const DEFAULT_ERROR_HI: Record<ApiErrorCode, string> = {
  VALIDATION_ERROR: "अनुरोध पैरामीटर अमान्य हैं।",
  NOT_FOUND: "अनुरोधित रिकॉर्ड नहीं मिला।",
  RATE_LIMITED: "बहुत अधिक अनुरोध। कृपया थोड़ी देर बाद प्रयास करें।",
  DATABASE_UNAVAILABLE: "डेटाबेस अस्थायी रूप से अनुपलब्ध है।",
  INTERNAL_ERROR: "सर्वर में अप्रत्याशित त्रुटि हुई।",
};

export function errorResponse(
  code: ApiErrorCode,
  message: string,
  status: number,
  opts?: {
    requestId?: string;
    source?: DataSource;
    messageHi?: string;
    details?: Record<string, string[]>;
    headers?: HeadersInit;
    lang?: Lang;
  },
): NextResponse<ApiResponse<null>> {
  const meta = buildMeta({
    requestId: opts?.requestId,
    source: opts?.source ?? "postgres",
    degraded: code === "DATABASE_UNAVAILABLE",
  });
  const headers = new Headers(opts?.headers);
  headers.set("X-Request-Id", meta.requestId);
  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }
  const error: ApiError = {
    code,
    message,
    messageHi: opts?.messageHi ?? DEFAULT_ERROR_HI[code],
  };
  if (opts?.details) error.details = opts.details;

  return NextResponse.json(
    { data: null, meta, error },
    { status, headers },
  );
}

export function zodFieldErrors(error: ZodError): Record<string, string[]> {
  const flattened = error.flatten();
  const normalized: Record<string, string[]> = {};
  if (flattened.formErrors.length > 0) {
    normalized._form = flattened.formErrors.map(String);
  }
  for (const [key, value] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(value) && value.length > 0) {
      normalized[key] = value.map(String);
    }
  }
  return normalized;
}

export function searchParamsToRecord(
  searchParams: URLSearchParams,
): Record<string, string> {
  const record: Record<string, string> = {};
  const multiAllowlist = new Set(["filters"]);
  for (const key of new Set(searchParams.keys())) {
    const values = searchParams.getAll(key);
    if (multiAllowlist.has(key) && values.length > 1) {
      record[key] = values.join(",");
    } else {
      const last = values[values.length - 1];
      if (last !== undefined) record[key] = last;
    }
  }
  return record;
}
