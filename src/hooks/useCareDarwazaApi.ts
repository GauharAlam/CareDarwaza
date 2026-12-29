"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import type { DisplayLang } from "@/lib/i18n/types";
import {
  bloodResponseSchema,
  doctorsResponseSchema,
  facilitiesResponseSchema,
  facilityDetailResponseSchema,
  facilityReportResponseSchema,
  locationsResponseSchema,
  mapGridResponseSchema,
  statsSummaryResponseSchema,
  type ApiErrorCode,
  type ApiMeta,
  type BloodComponentEnum,
  type BloodGroupEnum,
  type DiscoveryMode,
  type FacilityFilterChip,
  type FacilityReportBody,
  type Lang,
} from "@/lib/validators";

export type FacilitiesData = NonNullable<
  z.infer<typeof facilitiesResponseSchema>["data"]
>;
export type FacilityDetailData = NonNullable<
  z.infer<typeof facilityDetailResponseSchema>["data"]
>;
export type BloodData = NonNullable<
  z.infer<typeof bloodResponseSchema>["data"]
>;
export type DoctorsData = NonNullable<
  z.infer<typeof doctorsResponseSchema>["data"]
>;
export type MapGridData = NonNullable<
  z.infer<typeof mapGridResponseSchema>["data"]
>;
export type LocationsData = NonNullable<
  z.infer<typeof locationsResponseSchema>["data"]
>;
export type StatsSummaryData = NonNullable<
  z.infer<typeof statsSummaryResponseSchema>["data"]
>;

export interface ApiEnvelopeResult<T> {
  data: T;
  meta: ApiMeta;
}

export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly messageHi: string;
  readonly status: number;
  readonly requestId: string | null;
  readonly details?: Record<string, string[]>;

  constructor(opts: {
    code: ApiErrorCode;
    message: string;
    messageHi: string;
    status: number;
    requestId?: string | null;
    details?: Record<string, string[]>;
  }) {
    super(opts.message);
    this.name = "ApiClientError";
    this.code = opts.code;
    this.messageHi = opts.messageHi;
    this.status = opts.status;
    this.requestId = opts.requestId ?? null;
    this.details = opts.details;
  }
}

export function toApiLang(displayLang: DisplayLang): Lang {
  return displayLang === "hi" ? "hi" : "en";
}

function appendParam(
  params: URLSearchParams,
  key: string,
  value: string | number | boolean | null | undefined,
) {
  if (value === undefined || value === null) return;
  if (typeof value === "string" && value.trim() === "") return;
  params.set(key, String(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseErrorPayload(
  payload: unknown,
  status: number,
): ApiClientError {
  if (isRecord(payload)) {
    const err = isRecord(payload.error) ? payload.error : null;
    const meta = isRecord(payload.meta) ? payload.meta : null;
    const requestId =
      meta && typeof meta.requestId === "string" ? meta.requestId : null;

    if (
      err &&
      typeof err.message === "string" &&
      typeof err.messageHi === "string" &&
      typeof err.code === "string"
    ) {
      const code: ApiErrorCode =
        err.code === "VALIDATION_ERROR" ||
        err.code === "NOT_FOUND" ||
        err.code === "RATE_LIMITED" ||
        err.code === "DATABASE_UNAVAILABLE" ||
        err.code === "INTERNAL_ERROR"
          ? err.code
          : "INTERNAL_ERROR";

      return new ApiClientError({
        code,
        message: err.message,
        messageHi: err.messageHi,
        status,
        requestId,
      });
    }
  }

  return new ApiClientError({
    code: status === 404 ? "NOT_FOUND" : status === 400 ? "VALIDATION_ERROR" : "INTERNAL_ERROR",
    message: `Request failed with status ${status}.`,
    messageHi: `अनुरोध विफल रहा (स्थिति ${status})।`,
    status,
  });
}

async function fetchValidatedEnvelope<
  TSchema extends z.ZodType<{
    data: unknown;
    meta: ApiMeta;
    error: { code: ApiErrorCode; message: string; messageHi: string; details?: Record<string, string[]> } | null;
  }>,
>(
  url: string,
  schema: TSchema,
  signal?: AbortSignal,
  /** When given, sent as a JSON POST instead of a GET. */
  postBody?: unknown,
): Promise<ApiEnvelopeResult<NonNullable<z.infer<TSchema>["data"]>>> {
  let response: Response;
  const timeoutSignal =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(15_000)
      : undefined;
  const combinedSignal =
    signal && timeoutSignal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([signal, timeoutSignal])
      : signal ?? timeoutSignal;

  try {
    response = await fetch(url, {
      ...(postBody === undefined
        ? { method: "GET", headers: { Accept: "application/json" } }
        : {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify(postBody),
          }),
      signal: combinedSignal,
    });
  } catch (err) {
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      (signal?.aborted ?? false)
    ) {
      throw err;
    }
    throw new ApiClientError({
      code: "INTERNAL_ERROR",
      message: "Network error while contacting CareDarwaza API.",
      messageHi: "केयर दरवाज़ा एपीआई से संपर्क करने में नेटवर्क त्रुटि हुई।",
      status: 0,
    });
  }

  let rawJson: unknown = null;
  try {
    rawJson = (await response.json()) as unknown;
  } catch {
    throw parseErrorPayload(null, response.status);
  }

  if (!response.ok) {
    throw parseErrorPayload(rawJson, response.status);
  }

  const parsed = schema.safeParse(rawJson);
  if (!parsed.success) {
    throw new ApiClientError({
      code: "INTERNAL_ERROR",
      message: "Received unexpected response format from server.",
      messageHi: "सर्वर से अप्रत्याशित डेटा प्रारूप प्राप्त हुआ।",
      status: response.status,
    });
  }

  if (parsed.data.error) {
    throw new ApiClientError({
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      messageHi: parsed.data.error.messageHi,
      status: response.status,
      requestId: parsed.data.meta.requestId,
      details: parsed.data.error.details,
    });
  }

  if (parsed.data.data === null) {
    throw new ApiClientError({
      code: "NOT_FOUND",
      message: "No data returned by server.",
      messageHi: "सर्वर द्वारा कोई डेटा वापस नहीं किया गया।",
      status: response.status,
      requestId: parsed.data.meta.requestId,
    });
  }

  return {
    data: parsed.data.data as NonNullable<z.infer<TSchema>["data"]>,
    meta: parsed.data.meta,
  };
}

export interface FacilitiesQueryParams {
  q?: string;
  state?: string | null;
  district?: string | null;
  cellId?: string | null;
  filters?: ReadonlyArray<FacilityFilterChip>;
  lat?: number | null;
  lng?: number | null;
  /** Only used together with lat and lng. The server defaults to 25 km. */
  radiusKm?: number;
  page?: number;
  limit?: number;
  lang: Lang;
}

export function useFacilitiesQuery(
  params: FacilitiesQueryParams,
  options?: { enabled?: boolean },
) {
  const qs = new URLSearchParams();
  appendParam(qs, "q", params.q?.trim());
  appendParam(qs, "state", params.state);
  appendParam(qs, "district", params.district);
  appendParam(qs, "cellId", params.cellId);
  if (params.filters && params.filters.length > 0) {
    qs.set("filters", [...params.filters].sort().join(","));
  }
  if (
    params.lat !== undefined &&
    params.lat !== null &&
    params.lng !== undefined &&
    params.lng !== null
  ) {
    appendParam(qs, "lat", params.lat.toFixed(4));
    appendParam(qs, "lng", params.lng.toFixed(4));
    appendParam(qs, "radiusKm", params.radiusKm);
  }
  appendParam(qs, "page", params.page ?? 1);
  appendParam(qs, "limit", params.limit ?? 24);
  appendParam(qs, "lang", params.lang);

  const queryString = qs.toString();

  return useQuery({
    queryKey: ["facilities", queryString],
    queryFn: ({ signal }) =>
      fetchValidatedEnvelope(
        `/api/facilities?${queryString}`,
        facilitiesResponseSchema,
        signal,
      ),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useFacilityDetailQuery(
  idOrSlug: string | null,
  lang: Lang,
) {
  const qs = new URLSearchParams();
  appendParam(qs, "lang", lang);
  const encodedId = idOrSlug ? encodeURIComponent(idOrSlug) : "";

  return useQuery({
    queryKey: ["facility-detail", encodedId, lang],
    queryFn: ({ signal }) =>
      fetchValidatedEnvelope(
        `/api/facilities/${encodedId}?${qs.toString()}`,
        facilityDetailResponseSchema,
        signal,
      ),
    enabled: Boolean(idOrSlug),
    staleTime: 60_000,
  });
}

export function useFacilityReportMutation(idOrSlug: string) {
  return useMutation({
    mutationFn: (report: FacilityReportBody) =>
      fetchValidatedEnvelope(
        `/api/facilities/${encodeURIComponent(idOrSlug)}/reports`,
        facilityReportResponseSchema,
        undefined,
        report,
      ),
  });
}

export interface BloodQueryParams {
  q?: string;
  group?: BloodGroupEnum | null;
  component?: BloodComponentEnum | null;
  state?: string | null;
  district?: string | null;
  cellId?: string | null;
  lat?: number | null;
  lng?: number | null;
  inStockOnly?: boolean;
  sort?: "units" | "distance" | "freshness";
  page?: number;
  limit?: number;
  lang: Lang;
}

export function useBloodQuery(
  params: BloodQueryParams,
  options?: { enabled?: boolean },
) {
  const qs = new URLSearchParams();
  appendParam(qs, "q", params.q?.trim());
  appendParam(qs, "group", params.group);
  appendParam(qs, "component", params.component);
  appendParam(qs, "state", params.state);
  appendParam(qs, "district", params.district);
  appendParam(qs, "cellId", params.cellId);
  if (
    params.lat !== undefined &&
    params.lat !== null &&
    params.lng !== undefined &&
    params.lng !== null
  ) {
    appendParam(qs, "lat", params.lat.toFixed(4));
    appendParam(qs, "lng", params.lng.toFixed(4));
  }
  appendParam(qs, "inStockOnly", params.inStockOnly ?? false);
  appendParam(qs, "sort", params.sort);
  appendParam(qs, "page", params.page ?? 1);
  appendParam(qs, "limit", params.limit ?? 24);
  appendParam(qs, "lang", params.lang);

  const queryString = qs.toString();

  return useQuery({
    queryKey: ["blood", queryString],
    queryFn: ({ signal }) =>
      fetchValidatedEnvelope(
        `/api/blood?${queryString}`,
        bloodResponseSchema,
        signal,
      ),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useBloodTickerQuery(
  lang: Lang,
  options?: { enabled?: boolean },
) {
  return useBloodQuery(
    {
      inStockOnly: true,
      sort: "freshness",
      page: 1,
      limit: 10,
      lang,
    },
    { enabled: options?.enabled ?? true },
  );
}

export interface DoctorsQueryParams {
  q?: string;
  specialty?: string | null;
  state?: string | null;
  district?: string | null;
  verifiedOnly?: boolean;
  page?: number;
  limit?: number;
  lang: Lang;
}

export function useDoctorsQuery(
  params: DoctorsQueryParams,
  options?: { enabled?: boolean },
) {
  const qs = new URLSearchParams();
  appendParam(qs, "q", params.q?.trim());
  appendParam(qs, "specialty", params.specialty);
  appendParam(qs, "state", params.state);
  appendParam(qs, "district", params.district);
  appendParam(qs, "verifiedOnly", params.verifiedOnly ?? false);
  appendParam(qs, "page", params.page ?? 1);
  appendParam(qs, "limit", params.limit ?? 24);
  appendParam(qs, "lang", params.lang);

  const queryString = qs.toString();

  return useQuery({
    queryKey: ["doctors", queryString],
    queryFn: ({ signal }) =>
      fetchValidatedEnvelope(
        `/api/doctors?${queryString}`,
        doctorsResponseSchema,
        signal,
      ),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export interface MapGridQueryParams {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  mode: DiscoveryMode;
  filters?: ReadonlyArray<FacilityFilterChip>;
  group?: BloodGroupEnum | null;
  component?: BloodComponentEnum | null;
  state?: string | null;
  district?: string | null;
  inStockOnly?: boolean;
  lang: Lang;
}

export function useMapGridQuery(params: MapGridQueryParams) {
  const qs = new URLSearchParams();
  appendParam(qs, "minLat", params.minLat);
  appendParam(qs, "maxLat", params.maxLat);
  appendParam(qs, "minLng", params.minLng);
  appendParam(qs, "maxLng", params.maxLng);
  appendParam(qs, "mode", params.mode);
  if (params.filters && params.filters.length > 0) {
    qs.set("filters", [...params.filters].sort().join(","));
  }
  appendParam(qs, "group", params.group);
  appendParam(qs, "component", params.component);
  appendParam(qs, "state", params.state);
  appendParam(qs, "district", params.district);
  if (params.mode === "blood") {
    appendParam(qs, "inStockOnly", params.inStockOnly ?? false);
  }
  appendParam(qs, "lang", params.lang);

  const queryString = qs.toString();

  return useQuery({
    queryKey: ["map-grid", queryString],
    queryFn: ({ signal }) =>
      fetchValidatedEnvelope(
        `/api/map/grid?${queryString}`,
        mapGridResponseSchema,
        signal,
      ),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useLocationsQuery(
  stateCode: string | null | undefined,
  lang: Lang = "en",
  options?: { enabled?: boolean; q?: string },
) {
  const qs = new URLSearchParams();
  appendParam(qs, "state", stateCode);
  appendParam(qs, "q", options?.q);
  qs.set("includeCounts", "true");
  appendParam(qs, "lang", lang);

  const queryString = qs.toString();

  return useQuery({
    queryKey: ["locations", queryString],
    queryFn: ({ signal }) =>
      fetchValidatedEnvelope(
        `/api/locations?${queryString}`,
        locationsResponseSchema,
        signal,
      ),
    enabled: options?.enabled ?? true,
    staleTime: 5 * 60_000,
  });
}

export function useStatsSummaryQuery(lang: Lang = "en") {
  const qs = new URLSearchParams();
  appendParam(qs, "lang", lang);

  return useQuery({
    queryKey: ["stats-summary", lang],
    queryFn: ({ signal }) =>
      fetchValidatedEnvelope(
        `/api/stats/summary?${qs.toString()}`,
        statsSummaryResponseSchema,
        signal,
      ),
    staleTime: 60_000,
  });
}
