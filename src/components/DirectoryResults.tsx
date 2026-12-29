"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  SearchX,
  Stethoscope,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatFacilityArea } from "@/lib/facility-display";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { pickDialableNumber } from "@/lib/url-safety";
import { cn } from "@/lib/utils";
import type {
  ApiMeta,
  BloodComponentEnum,
  BloodStockItem,
  DiscoveryMode,
  DoctorItem,
  FacilitySummary,
  PaginationMeta,
} from "@/lib/validators";

export interface BloodSummaryStats {
  totalCentres: number;
  totalUnits: number;
  newestUpdateAt: string | null;
  staleCount: number;
}

export interface DirectoryResultsProps {
  displayLang: DisplayLang;
  mode: DiscoveryMode;
  isLoading: boolean;
  isFetching?: boolean;
  errorMessage?: string | null;
  errorMessageHi?: string | null;
  onRetry?: () => void;
  meta?: ApiMeta | null;
  pagination?: PaginationMeta | null;
  onPageChange?: (page: number) => void;
  facilities: ReadonlyArray<FacilitySummary>;
  bloodStocks: ReadonlyArray<BloodStockItem>;
  bloodSummary?: BloodSummaryStats | null;
  doctors: ReadonlyArray<DoctorItem>;
  selectedCellLabel: string | null;
  hasActiveFilters: boolean;
  onClearCell: () => void;
  onClearAllFilters: () => void;
  onOpenFacility: (facilityIdOrSlug: string) => void;
}

const COMPONENT_DISPLAY: Record<
  BloodComponentEnum,
  { en: string; hi: string }
> = {
  WHOLE_BLOOD: { en: "Whole Blood", hi: "संपूर्ण रक्त" },
  PRBC: { en: "PRBC", hi: "पीआरबीसी" },
  PLATELETS: { en: "Platelets", hi: "प्लेटलेट्स" },
  PLASMA: { en: "Plasma", hi: "प्लाज़्मा" },
};

function formatIstTimestamp(iso: string): string {
  return `${new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })} IST`;
}

export function DirectoryResultsSkeleton() {
  return (
    <div
      aria-label="Loading directory results"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="space-y-3 rounded-2xl border border-[#E3ECF7] bg-white p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
          <div className="flex gap-2 pt-2">
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <Skeleton className="mt-3 h-9 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

function getSourceBadgeText(
  meta: ApiMeta | null | undefined,
  displayLang: DisplayLang,
): string {
  if (!meta) {
    return displayLang === "hi" ? "लाइव एपीआई" : "Live API";
  }
  switch (meta.source) {
    case "demo":
      return displayLang === "hi"
        ? "डेमो डेटासेट (डेटाबेस ऑफ़लाइन)"
        : displayLang === "en"
          ? "Demo dataset"
          : "Demo / डेमो dataset";
    case "redis":
      return displayLang === "hi" ? "कैश से तेज़ परिणाम" : "Live API (cached)";
    case "eraktkosh":
      return displayLang === "hi" ? "e-RaktKosh लाइव फ़ीड" : "e-RaktKosh live feed";
    case "nmc":
      return displayLang === "hi" ? "NMC रजिस्ट्री लाइव" : "NMC live registry";
    case "abdm_hpr":
      return displayLang === "hi" ? "ABDM HPR लाइव" : "ABDM HPR live";
    default:
      return displayLang === "hi" ? "लाइव PostgreSQL + PostGIS" : "Live PostgreSQL + PostGIS";
  }
}

export function DirectoryResults({
  displayLang,
  mode,
  isLoading,
  isFetching = false,
  errorMessage = null,
  errorMessageHi = null,
  onRetry,
  meta = null,
  pagination = null,
  onPageChange,
  facilities,
  bloodStocks,
  bloodSummary = null,
  doctors,
  selectedCellLabel,
  hasActiveFilters,
  onClearCell,
  onClearAllFilters,
  onOpenFacility,
}: DirectoryResultsProps) {
  const shownOnPage =
    mode === "nearby"
      ? facilities.length
      : mode === "blood"
        ? bloodStocks.length
        : doctors.length;
  const totalCount = pagination?.total ?? shownOnPage;

  const sectionHeading =
    mode === "nearby"
      ? displayLang === "hi"
        ? "निकटतम स्वास्थ्य केंद्र"
        : "Healthcare Facilities"
      : mode === "blood"
        ? displayLang === "hi"
          ? "उपलब्ध रक्त स्टॉक"
          : "Blood Centres & Stock"
        : displayLang === "hi"
          ? "पंजीकृत डॉक्टर निर्देशिका"
          : "Verified Doctor Directory";

  return (
    <section
      id="results"
      aria-label={sectionHeading}
      className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8"
    >
      {/* Header Row */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-serif text-2xl font-semibold leading-snug tracking-tight text-[#0F1E3D]">
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {sectionHeading}
              </span>
            </h2>
            <Badge variant="accentSoft">
              {totalCount.toLocaleString("en-IN")}
            </Badge>
            {isFetching && !isLoading ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Loader2 className="size-3.5 animate-spin text-[#F97316]" aria-hidden="true" />
                <span>{displayLang === "hi" ? "अपडेट हो रहा है…" : "Updating…"}</span>
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 sm:text-sm">
            <span className={displayLang === "hi" ? "font-devanagari" : ""}>
              {getSourceBadgeText(meta, displayLang)}
            </span>
            {meta?.source === "demo" ? (
              <Badge variant="warning">
                {displayLang === "en" ? "Demo" : displayLang === "hi" ? "डेमो" : "Demo / डेमो"}
              </Badge>
            ) : null}
            {meta?.degraded ? (
              <Badge variant="warning">
                <AlertTriangle className="size-3" aria-hidden="true" />
                <span>
                  {displayLang === "hi"
                    ? "वैकल्पिक डेटा"
                    : "Degraded fallback"}
                </span>
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedCellLabel ? (
            <button
              type="button"
              onClick={onClearCell}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F97316]/40 bg-[#F97316]/10 px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#F97316]/20"
            >
              <span>Map cell: {selectedCellLabel}</span>
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClearAllFilters}
              className="rounded-full"
            >
              {pickText(SITE_COPY.clearFilters, displayLang)}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Blood Mode Summary Strip */}
      {mode === "blood" && bloodSummary && !isLoading && !errorMessage ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#F43F5E]/20 bg-[#F43F5E]/5 px-4 py-2.5 text-xs font-semibold text-[#0F1E3D]">
          <span className="inline-flex items-center gap-1.5">
            <Droplets className="size-3.5 text-[#F43F5E]" aria-hidden="true" />
            <span>
              {displayLang === "hi"
                ? `${bloodSummary.totalCentres} रक्त केंद्र`
                : `${bloodSummary.totalCentres} blood centres`}
            </span>
          </span>
          <span aria-hidden="true" className="text-slate-300">
            •
          </span>
          <span className="text-[#0F766E]">
            {displayLang === "hi"
              ? `${bloodSummary.totalUnits.toLocaleString("en-IN")} यूनिट उपलब्ध`
              : `${bloodSummary.totalUnits.toLocaleString("en-IN")} units available`}
          </span>
          {bloodSummary.staleCount > 0 ? (
            <>
              <span aria-hidden="true" className="text-slate-300">
                •
              </span>
              <span className="text-amber-700">
                {displayLang === "hi"
                  ? `${bloodSummary.staleCount} पुराने अपडेट (>6 घंटे)`
                  : `${bloodSummary.staleCount} older updates (>6h)`}
              </span>
            </>
          ) : null}
        </div>
      ) : null}

      {isLoading ? (
        <DirectoryResultsSkeleton />
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-3xl border border-[#F43F5E]/30 bg-white px-6 py-14 text-center"
        >
          <div className="mb-3 inline-flex size-12 items-center justify-center rounded-2xl bg-[#F43F5E]/10 text-[#BE123C]">
            <AlertTriangle className="size-6" aria-hidden="true" />
          </div>
          <h3 className="font-serif text-xl font-semibold leading-snug text-[#0F1E3D]">
            {displayLang === "hi"
              ? "डेटा लोड करने में समस्या हुई"
              : "Could not load live results"}
          </h3>
          <p
            lang={displayLang === "hi" ? "hi" : undefined}
            className={cn(
              "mt-2 max-w-md text-sm leading-relaxed text-slate-600",
              displayLang === "hi" ? "font-devanagari" : "",
            )}
          >
            {displayLang === "hi" && errorMessageHi ? errorMessageHi : errorMessage}
          </p>
          {onRetry ? (
            <Button
              type="button"
              onClick={onRetry}
              className="mt-5 rounded-full"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>{displayLang === "hi" ? "पुनः प्रयास करें" : "Retry"}</span>
            </Button>
          ) : null}
        </div>
      ) : shownOnPage === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#CBD5E1] bg-white px-6 py-14 text-center">
          <div className="mb-3 inline-flex size-12 items-center justify-center rounded-2xl bg-[#E3ECF7] text-[#0F1E3D]">
            <SearchX className="size-6" aria-hidden="true" />
          </div>
          <h3 className="font-serif text-xl font-semibold leading-snug text-[#0F1E3D]">
            <span className={displayLang === "hi" ? "font-devanagari" : ""}>
              {pickText(SITE_COPY.noResultsTitle, displayLang)}
            </span>
          </h3>
          {displayLang === "both" ? (
            <p
              lang="hi"
              className="font-devanagari mt-1 text-sm font-medium text-[#C2410C]"
            >
              {SITE_COPY.noResultsTitle.hi}
            </p>
          ) : null}
          <p
            lang={displayLang === "hi" ? "hi" : undefined}
            className={cn(
              "mt-2 max-w-md text-sm leading-relaxed text-slate-600",
              displayLang === "hi" ? "font-devanagari" : "",
            )}
          >
            {pickText(SITE_COPY.noResultsBody, displayLang)}
          </p>
          <Button
            type="button"
            onClick={onClearAllFilters}
            className="mt-5 rounded-full"
          >
            {pickText(SITE_COPY.clearFilters, displayLang)}
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {mode === "nearby"
              ? facilities.map((fac) => {
                  const dial = pickDialableNumber(fac.emergencyPhone, fac.phone);
                  return (
                  <article
                    key={fac.id}
                    className="group flex min-w-0 flex-col justify-between rounded-2xl border border-[#E3ECF7] bg-white p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#14B8A6]/50 hover:shadow-md"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {fac.isVerified ? (
                            <Badge variant="verified">
                              <BadgeCheck className="size-3" aria-hidden="true" />
                              <span>{pickText(SITE_COPY.verified, displayLang)}</span>
                            </Badge>
                          ) : null}
                          {fac.capabilities.hasEmergency ? (
                            <Badge variant="emergency">
                              {fac.capabilities.is24x7 ? "24×7 " : ""}
                              {displayLang === "hi" ? "आपातकालीन" : "Emergency"}
                            </Badge>
                          ) : null}
                        </div>

                        {fac.distanceKm !== null ? (
                          <span className="text-xs font-bold text-[#0F766E]">
                            {fac.distanceKm.toFixed(1)} km
                          </span>
                        ) : fac.locationApproximate ? (
                          <span
                            title={pickText(
                              SITE_COPY.approximateLocationNote,
                              displayLang,
                            )}
                            className={cn(
                              "text-[11px] font-semibold text-slate-500",
                              displayLang === "hi" ? "font-devanagari" : "",
                            )}
                          >
                            {pickText(SITE_COPY.approximateLocation, displayLang)}
                          </span>
                        ) : null}
                      </div>

                      <div>
                        <h3 className="font-serif text-lg font-semibold leading-snug text-[#0F1E3D] transition-colors group-hover:text-[#F97316]">
                          <Link
                            href={`/hospital/${fac.slug}`}
                            className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                          >
                            {displayLang === "hi" ? (
                              <span lang="hi" className="font-devanagari">
                                {fac.nameHi}
                              </span>
                            ) : (
                              fac.name
                            )}
                          </Link>
                        </h3>
                        {displayLang === "both" ? (
                          <p
                            lang="hi"
                            className="font-devanagari mt-0.5 text-xs font-medium leading-[1.55] text-slate-600"
                          >
                            {fac.nameHi}
                          </p>
                        ) : null}
                      </div>

                      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-600">
                        <MapPin
                          className="mt-0.5 size-3.5 shrink-0 text-[#F97316]"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 break-words">
                          {formatFacilityArea(fac)}
                        </span>
                      </p>

                      <div className="flex flex-wrap gap-1.5">
                        {fac.capabilities.hasIcu ? (
                          <Badge variant="accentSoft">
                            ICU{fac.icuBeds > 0 ? ` ${fac.icuBeds}` : ""}
                          </Badge>
                        ) : null}
                        {fac.capabilities.hasBloodBank ? (
                          <Badge variant="accentSoft">
                            {displayLang === "hi" ? "रक्त केंद्र" : "Blood"}
                          </Badge>
                        ) : null}
                        {fac.capabilities.hasDelivery ? (
                          <Badge variant="accentSoft">
                            {displayLang === "hi" ? "प्रसव" : "Delivery"}
                          </Badge>
                        ) : null}
                        {fac.capabilities.hasPediatrics ? (
                          <Badge variant="accentSoft">
                            {displayLang === "hi" ? "बाल रोग" : "Sick child"}
                          </Badge>
                        ) : null}
                        {fac.capabilities.hasDialysis ? (
                          <Badge variant="accentSoft">
                            {displayLang === "hi" ? "डायलिसिस" : "Dialysis"}
                          </Badge>
                        ) : null}
                        {fac.ayushmanEmpaneled ? (
                          <Badge variant="outline">
                            {pickText(SITE_COPY.ayushman, displayLang)}
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3.5">
                      <Button
                        type="button"
                        variant="navy"
                        size="sm"
                        className="flex-1 rounded-xl"
                        onClick={() => onOpenFacility(fac.slug)}
                      >
                        {pickText(SITE_COPY.viewDetails, displayLang)}
                      </Button>
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="rounded-xl"
                      >
                        <Link
                          href={`/hospital/${fac.slug}`}
                          aria-label={`Full page for ${fac.name}`}
                        >
                          <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                            {displayLang === "hi" ? "पूरा पृष्ठ" : "Full page"}
                          </span>
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                      {dial ? (
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="rounded-xl px-2.5"
                        >
                          <a href={dial.href} aria-label={`Call ${fac.name}`}>
                            <Phone className="size-3.5" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">
                              {pickText(SITE_COPY.callNow, displayLang)}
                            </span>
                          </a>
                        </Button>
                      ) : (
                        <span
                          className={cn(
                            "w-full text-xs text-slate-500",
                            displayLang === "hi" ? "font-devanagari" : "",
                          )}
                        >
                          {pickText(SITE_COPY.phoneUnavailable, displayLang)}
                        </span>
                      )}
                    </div>
                  </article>
                  );
                })
              : null}

            {mode === "blood"
              ? bloodStocks.map((stk) => {
                  const comp = COMPONENT_DISPLAY[stk.component];
                  const targetSlug = stk.facilitySlug ?? stk.facilityId;
                  return (
                    <article
                      key={stk.inventoryId}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E3ECF7] bg-white p-5 shadow-xs transition-all hover:border-[#F43F5E]/40 hover:shadow-md"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="inline-flex min-w-12 shrink-0 items-center justify-center rounded-xl bg-[#F43F5E] px-2.5 py-2 text-base font-extrabold leading-none text-white shadow-xs">
                              {stk.bloodGroupLabel}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[#0F1E3D]">
                                {displayLang === "hi" ? comp.hi : comp.en}
                                {stk.componentSubtype
                                  ? ` (${stk.componentSubtype})`
                                  : ""}
                              </p>
                              <p className="truncate text-[11px] text-slate-500">
                                {stk.distanceKm !== null
                                  ? `${stk.distanceKm.toFixed(1)} km · `
                                  : ""}
                                {stk.state}
                              </p>
                            </div>
                          </div>

                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold",
                              stk.status === "AVAILABLE"
                                ? "bg-[#14B8A6]/15 text-[#0F766E]"
                                : "bg-[#F43F5E]/15 text-[#BE123C]",
                            )}
                          >
                            {stk.unitsAvailable} units
                          </span>
                        </div>

                        <div>
                          <h3 className="font-serif text-base font-semibold leading-snug text-[#0F1E3D]">
                            {displayLang === "hi" ? (
                              <span lang="hi" className="font-devanagari">
                                {stk.nameHi}
                              </span>
                            ) : (
                              stk.name
                            )}
                          </h3>
                          {displayLang === "both" ? (
                            <p
                              lang="hi"
                              className="font-devanagari mt-0.5 text-xs text-slate-600"
                            >
                              {stk.nameHi}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3.5" aria-hidden="true" />
                            <span>{formatIstTimestamp(stk.lastUpdatedAt)}</span>
                          </span>
                          {stk.is24x7 ? <Badge variant="verified">24×7</Badge> : null}
                        </div>

                        {stk.isStale ? (
                          <p className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                            <AlertTriangle
                              className="size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {pickText(SITE_COPY.staleWarning, displayLang)}
                            </span>
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3.5">
                        <Button
                          asChild
                          variant="destructive"
                          size="sm"
                          className="flex-1 rounded-xl"
                        >
                          <a href={`tel:${stk.emergencyPhone ?? stk.phone}`}>
                            <Phone className="size-3.5" aria-hidden="true" />
                            <span className="truncate">{stk.phone}</span>
                          </a>
                        </Button>
                        {targetSlug ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-xl"
                            onClick={() => onOpenFacility(targetSlug)}
                          >
                            <Droplets className="size-3.5" aria-hidden="true" />
                            <span>{displayLang === "hi" ? "विवरण" : "Details"}</span>
                          </Button>
                        ) : null}
                      </div>
                    </article>
                  );
                })
              : null}

            {mode === "doctor"
              ? doctors.map((doc) => {
                  const fullNameDisplay =
                    displayLang === "hi" && doc.fullNameHi
                      ? doc.fullNameHi
                      : doc.fullName;
                  const specialtyDisplay =
                    displayLang === "hi" && doc.specialtyHi
                      ? doc.specialtyHi
                      : doc.specialty;

                  return (
                    <article
                      key={doc.id}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#E3ECF7] bg-white p-5 shadow-xs transition-all hover:border-[#14B8A6]/50 hover:shadow-md"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge
                            variant={
                              doc.verificationStatus === "VERIFIED"
                                ? "verified"
                                : "warning"
                            }
                          >
                            <BadgeCheck className="size-3.5" aria-hidden="true" />
                            <span>{doc.verificationStatus}</span>
                          </Badge>
                          <span className="font-mono text-xs font-bold text-[#0F1E3D]">
                            {doc.registrationNumber}
                          </span>
                        </div>

                        <div>
                          <h3 className="font-serif text-lg font-semibold leading-snug text-[#0F1E3D]">
                            <span
                              lang={
                                displayLang === "hi" && doc.fullNameHi
                                  ? "hi"
                                  : undefined
                              }
                              className={
                                displayLang === "hi" && doc.fullNameHi
                                  ? "font-devanagari"
                                  : ""
                              }
                            >
                              {fullNameDisplay}
                            </span>
                          </h3>
                          {displayLang === "both" && doc.fullNameHi ? (
                            <p
                              lang="hi"
                              className="font-devanagari mt-0.5 text-xs text-slate-600"
                            >
                              {doc.fullNameHi}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1 text-xs text-slate-600">
                          <p className="inline-flex items-center gap-1.5 font-semibold text-[#0F1E3D]">
                            <Stethoscope
                              className="size-3.5 shrink-0 text-[#F97316]"
                              aria-hidden="true"
                            />
                            <span>{specialtyDisplay}</span>
                          </p>
                          <p>
                            {displayLang === "hi"
                              ? doc.councilNameHi
                              : doc.councilNameEn}
                            {doc.registrationYear
                              ? ` · Reg. ${doc.registrationYear}`
                              : ""}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {doc.qualifications.join(", ")}
                          </p>
                        </div>

                        {doc.hprLinked ? (
                          <Badge variant="accentSoft">ABDM HPR Linked</Badge>
                        ) : null}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3.5">
                        <span className="min-w-0 truncate text-xs font-medium text-slate-600">
                          {doc.city}, {doc.state}
                        </span>
                        {doc.affiliation ? (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="rounded-xl"
                              onClick={() =>
                                onOpenFacility(doc.affiliation!.facilitySlug)
                              }
                            >
                              {displayLang === "hi"
                                ? "अस्पताल देखें"
                                : "View hospital"}
                            </Button>
                            <Button
                              asChild
                              variant="ghost"
                              size="sm"
                              className="rounded-xl px-2"
                            >
                              <Link
                                href={`/hospital/${doc.affiliation.facilitySlug}`}
                                aria-label={`Open ${doc.affiliation.facilityName}`}
                              >
                                <ArrowUpRight
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Link>
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </article>
                  );
                })
              : null}
          </div>

          {/* Pagination Bar */}
          {pagination && pagination.totalPages > 1 && onPageChange ? (
            <nav
              aria-label="Results pagination"
              className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E3ECF7] bg-white px-4 py-3"
            >
              <p className="text-xs font-medium text-slate-600">
                {displayLang === "hi"
                  ? `पृष्ठ ${pagination.page} / ${pagination.totalPages} · कुल ${pagination.total.toLocaleString("en-IN")} परिणाम`
                  : `Page ${pagination.page} of ${pagination.totalPages} · ${pagination.total.toLocaleString("en-IN")} total`}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1}
                  onClick={() => onPageChange(pagination.page - 1)}
                  className="rounded-full"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>{displayLang === "hi" ? "पिछला" : "Prev"}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => onPageChange(pagination.page + 1)}
                  className="rounded-full"
                >
                  <span>{displayLang === "hi" ? "अगला" : "Next"}</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </section>
  );
}
