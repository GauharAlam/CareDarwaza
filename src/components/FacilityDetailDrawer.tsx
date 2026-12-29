"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Baby,
  BadgeCheck,
  Building2,
  Droplets,
  ExternalLink,
  HeartPulse,
  MapPin,
  Phone,
  RefreshCw,
  Siren,
  Stethoscope,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiClientError,
  toApiLang,
  useFacilityDetailQuery,
} from "@/hooks/useCareDarwazaApi";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { pickDialableNumber, toSafeHttpUrl } from "@/lib/url-safety";
import { cn } from "@/lib/utils";
import type { BloodComponentEnum } from "@/lib/validators";

export interface FacilityDetailDrawerProps {
  facilityIdOrSlug: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectFacility: (facilityIdOrSlug: string) => void;
  displayLang: DisplayLang;
}

const COMPONENT_LABEL: Record<BloodComponentEnum, string> = {
  WHOLE_BLOOD: "Whole Blood",
  PRBC: "PRBC",
  PLATELETS: "Platelets",
  PLASMA: "Plasma",
};

function DrawerSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-3 bg-[#0F1E3D] p-6 pr-12">
        <div className="flex gap-2">
          <Skeleton className="h-5 w-20 rounded-full bg-white/15" />
          <Skeleton className="h-5 w-24 rounded-full bg-white/15" />
        </div>
        <Skeleton className="h-8 w-4/5 bg-white/15" />
        <Skeleton className="h-4 w-3/5 bg-white/15" />
        <div className="flex gap-2 pt-2">
          <Skeleton className="h-9 w-36 rounded-full bg-white/15" />
          <Skeleton className="h-9 w-28 rounded-full bg-white/15" />
        </div>
      </div>
      <div className="space-y-4 p-6">
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
          <Skeleton className="h-20 rounded-2xl" />
        </div>
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
    </div>
  );
}

export function FacilityDetailDrawer({
  facilityIdOrSlug,
  open,
  onOpenChange,
  onSelectFacility,
  displayLang,
}: FacilityDetailDrawerProps) {
  const apiLang = toApiLang(displayLang);
  const detailQuery = useFacilityDetailQuery(
    open ? facilityIdOrSlug : null,
    apiLang,
  );

  const envelope = detailQuery.data;
  const facility = envelope?.data.facility ?? null;
  const emergencyDial = pickDialableNumber(facility?.emergencyPhone);
  const primaryDial = emergencyDial ?? pickDialableNumber(facility?.phone);
  const bloodInventory = envelope?.data.bloodInventory ?? [];
  const doctors = envelope?.data.doctors ?? [];
  const nearbyFacilities = envelope?.data.nearbyFacilities ?? [];
  const meta = envelope?.meta ?? null;

  const capabilities = facility
    ? [
        {
          key: "emergency",
          labelEn: "24×7 Emergency",
          labelHi: "आपातकालीन",
          enabled: facility.capabilities.hasEmergency,
          Icon: Siren,
        },
        {
          key: "icu",
          labelEn: "ICU Beds",
          labelHi: "आईसीयू बेड",
          enabled: facility.capabilities.hasIcu,
          Icon: Activity,
        },
        {
          key: "blood",
          labelEn: "Blood Bank",
          labelHi: "रक्त केंद्र",
          enabled: facility.capabilities.hasBloodBank,
          Icon: Droplets,
        },
        {
          key: "delivery",
          labelEn: "Delivery / Maternity",
          labelHi: "प्रसव सुविधा",
          enabled: facility.capabilities.hasDelivery,
          Icon: HeartPulse,
        },
        {
          key: "sick_child",
          labelEn: "Paediatrics / Sick Child",
          labelHi: "बीमार बच्चा",
          enabled: facility.capabilities.hasPediatrics,
          Icon: Baby,
        },
        {
          key: "dialysis",
          labelEn: "Dialysis Unit",
          labelHi: "डायलिसिस",
          enabled: facility.capabilities.hasDialysis,
          Icon: Activity,
        },
      ]
    : [];

  const queryError =
    detailQuery.error instanceof ApiClientError ? detailQuery.error : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full max-w-lg flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl"
      >
        {detailQuery.isLoading ? (
          <>
            <SheetHeader className="sr-only">
              <SheetTitle>Loading facility details</SheetTitle>
              <SheetDescription>Fetching live facility profile</SheetDescription>
            </SheetHeader>
            <DrawerSkeleton />
          </>
        ) : detailQuery.isError ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <SheetHeader className="sr-only">
              <SheetTitle>Error loading facility</SheetTitle>
              <SheetDescription>Unable to retrieve hospital details</SheetDescription>
            </SheetHeader>
            <div className="mb-3 inline-flex size-12 items-center justify-center rounded-2xl bg-[#F43F5E]/10 text-[#BE123C]">
              <AlertTriangle className="size-6" aria-hidden="true" />
            </div>
            <h3 className="font-serif text-xl font-semibold text-[#0F1E3D]">
              {displayLang === "hi"
                ? "अस्पताल विवरण लोड नहीं हुआ"
                : "Could not load facility details"}
            </h3>
            <p className="mt-2 max-w-sm text-sm text-slate-600">
              {displayLang === "hi" && queryError
                ? queryError.messageHi
                : queryError?.message ?? "Please try again."}
            </p>
            <Button
              type="button"
              onClick={() => void detailQuery.refetch()}
              className="mt-5 rounded-full"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>{displayLang === "hi" ? "पुनः प्रयास" : "Retry"}</span>
            </Button>
          </div>
        ) : facility ? (
          <>
            {/* Dark Header Banner */}
            <div className="bg-[#0F1E3D] p-6 pr-12 text-white">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {facility.isVerified ? (
                  <Badge className="border-[#14B8A6]/40 bg-[#14B8A6]/20 text-[#5EEAD4]">
                    <BadgeCheck className="size-3.5" aria-hidden="true" />
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {pickText(SITE_COPY.verified, displayLang)}
                    </span>
                  </Badge>
                ) : null}
                {facility.ayushmanEmpaneled ? (
                  <Badge variant="pillDark">
                    {pickText(SITE_COPY.ayushman, displayLang)}
                  </Badge>
                ) : null}
                <Badge variant="pillDark">
                  {facility.facilityType.replace(/_/g, " ")}
                </Badge>
                {meta?.source === "demo" ? (
                  <Badge className="border-[#FDBA74]/40 bg-[#F97316]/20 text-[#FDBA74]">
                    {displayLang === "hi" ? "डेमो" : "Demo"}
                  </Badge>
                ) : null}
              </div>

              <SheetHeader className="p-0 pr-0">
                <SheetTitle className="font-serif text-xl font-semibold leading-snug text-white sm:text-2xl">
                  {displayLang === "hi" ? (
                    <span lang="hi" className="font-devanagari">
                      {facility.nameHi}
                    </span>
                  ) : (
                    facility.name
                  )}
                </SheetTitle>
                <SheetDescription className="mt-1 text-sm leading-relaxed text-[#FDBA74]">
                  {displayLang === "hi" ? (
                    facility.name
                  ) : (
                    <span lang="hi" className="font-devanagari">
                      {facility.nameHi}
                    </span>
                  )}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#E3ECF7]">
                <span className="inline-flex items-start gap-1.5">
                  <MapPin
                    className="mt-0.5 size-3.5 shrink-0 text-[#FDBA74]"
                    aria-hidden="true"
                  />
                  <span>
                    {displayLang === "hi"
                      ? facility.addressHi
                      : facility.addressEn}{" "}
                    — {facility.pincode}
                  </span>
                </span>
                {facility.distanceKm !== null ? (
                  <span className="rounded-full bg-[#1E3561] px-2.5 py-0.5 font-semibold text-[#5EEAD4]">
                    {facility.distanceKm.toFixed(1)} km
                  </span>
                ) : null}
              </div>
              {facility.locationApproximate ? (
                <p
                  className={cn(
                    "mt-3 rounded-xl border border-[#FDBA74]/30 bg-[#1E3561]/80 px-3 py-2 text-xs leading-relaxed text-[#FDBA74]",
                    displayLang === "hi" ? "font-devanagari" : "",
                  )}
                >
                  {pickText(SITE_COPY.approximateLocationNote, displayLang)}
                </p>
              ) : null}

              <div className="mt-5 flex flex-wrap gap-2.5">
                {primaryDial ? (
                  <Button asChild size="sm" className="rounded-full">
                    <a href={primaryDial.href}>
                      <Phone className="size-3.5" aria-hidden="true" />
                      <span>
                        {emergencyDial ? "Emergency" : "Call"}{" "}
                        {primaryDial.label}
                      </span>
                    </a>
                  </Button>
                ) : (
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full border border-white/15 px-3 py-1.5 text-xs font-medium text-[#CBD5E1]",
                      displayLang === "hi" ? "font-devanagari" : "",
                    )}
                  >
                    {pickText(SITE_COPY.phoneUnavailable, displayLang)}
                  </span>
                )}
                <Button
                  asChild
                  size="sm"
                  variant="pillDark"
                  className="rounded-full"
                >
                  <Link href={`/hospital/${facility.slug}`}>
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {displayLang === "en"
                        ? "Full page"
                        : displayLang === "hi"
                          ? "पूरा पृष्ठ"
                          : "Full page / पूरा पृष्ठ"}
                    </span>
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
                {toSafeHttpUrl(facility.website) ? (
                  <Button
                    asChild
                    size="sm"
                    variant="pillDark"
                    className="rounded-full"
                  >
                    <a
                      href={toSafeHttpUrl(facility.website)!}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>Website</span>
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Body Sections */}
            <div className="space-y-6 p-6">
              {meta?.degraded ? (
                <p className="inline-flex w-full items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    {displayLang === "hi"
                      ? "कैश अस्थायी रूप से अनुपलब्ध — वैकल्पिक स्रोत से डेटा दिखाया गया।"
                      : "Serving degraded fallback response while an upstream service recovers."}
                  </span>
                </p>
              ) : null}

              {/* Bed Snapshot */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-[#E3ECF7] bg-[#F7F8FA] p-3 text-center">
                  <p className="font-serif text-2xl font-bold text-[#0F1E3D]">
                    {facility.totalBeds}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {displayLang === "hi" ? "कुल बेड" : "Total beds"}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E3ECF7] bg-[#F7F8FA] p-3 text-center">
                  <p className="font-serif text-2xl font-bold text-[#0F766E]">
                    {facility.icuBeds}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {displayLang === "hi" ? "आईसीयू बेड" : "ICU beds"}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E3ECF7] bg-[#F7F8FA] p-3 text-center">
                  <p className="font-serif text-2xl font-bold text-[#0F1E3D]">
                    {facility.ventilators}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {displayLang === "hi" ? "वेंटिलेटर" : "Ventilators"}
                  </p>
                </div>
              </div>

              {/* Capabilities Matrix */}
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0F1E3D]">
                  <Building2
                    className="size-4 text-[#F97316]"
                    aria-hidden="true"
                  />
                  <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                    {displayLang === "hi"
                      ? "उपलब्ध सेवाएँ और सुविधाएँ"
                      : "Clinical Capabilities"}
                  </span>
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {capabilities.map(
                    ({ key, labelEn, labelHi, enabled, Icon }) => (
                      <div
                        key={key}
                        className={cn(
                          "flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold leading-[1.45]",
                          enabled
                            ? "border-[#14B8A6]/35 bg-[#14B8A6]/10 text-[#0F766E]"
                            : "border-slate-200 bg-slate-50 text-slate-400",
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span
                          className={
                            displayLang === "hi" ? "font-devanagari" : ""
                          }
                        >
                          {displayLang === "hi" ? labelHi : labelEn}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              </section>

              {/* Blood Stock Snapshot */}
              {bloodInventory.length > 0 ? (
                <section>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0F1E3D]">
                    <Droplets
                      className="size-4 text-[#F43F5E]"
                      aria-hidden="true"
                    />
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {displayLang === "hi"
                        ? "रक्त स्टॉक स्नैपशॉट"
                        : "Blood Stock Snapshot"}
                    </span>
                  </h3>
                  <div className="space-y-2">
                    {bloodInventory.map((stk, idx) => (
                      <div
                        key={`${stk.bloodCentreId}-${stk.bloodGroup}-${stk.component}-${idx}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#E3ECF7] bg-[#F7F8FA] px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="inline-flex min-w-10 shrink-0 items-center justify-center rounded-lg bg-[#F43F5E] px-2 py-1 text-xs font-bold text-white">
                            {stk.label}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[#0F1E3D]">
                              {COMPONENT_LABEL[stk.component]}
                              {stk.componentSubtype
                                ? ` (${stk.componentSubtype})`
                                : ""}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              Updated{" "}
                              {new Date(stk.lastUpdatedAt).toLocaleString(
                                "en-IN",
                                {
                                  timeZone: "Asia/Kolkata",
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                },
                              )}{" "}
                              IST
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
                    ))}
                  </div>
                </section>
              ) : null}

              {/* Linked Registered Doctors */}
              {doctors.length > 0 ? (
                <section>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0F1E3D]">
                    <Stethoscope
                      className="size-4 text-[#0F1E3D]"
                      aria-hidden="true"
                    />
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {displayLang === "hi"
                        ? "संबद्ध पंजीकृत डॉक्टर"
                        : "Linked Registered Doctors"}
                    </span>
                  </h3>
                  <div className="space-y-2">
                    {doctors.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E3ECF7] bg-white px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0F1E3D]">
                            {displayLang === "hi" && doc.fullNameHi
                              ? doc.fullNameHi
                              : doc.fullName}
                          </p>
                          <p className="truncate text-xs text-slate-600">
                            {displayLang === "hi" && doc.specialtyHi
                              ? doc.specialtyHi
                              : doc.specialty}{" "}
                            · {doc.registrationNumber}
                          </p>
                        </div>
                        <Badge
                          variant={
                            doc.verificationStatus === "VERIFIED"
                              ? "verified"
                              : "warning"
                          }
                        >
                          {doc.verificationStatus}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {/* Nearby Emergency Alternatives */}
              {nearbyFacilities.length > 0 ? (
                <section>
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#0F1E3D]">
                    <Siren
                      className="size-4 text-[#F43F5E]"
                      aria-hidden="true"
                    />
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {displayLang === "hi"
                        ? "निकटतम वैकल्पिक अस्पताल"
                        : "Nearby Emergency Alternatives"}
                    </span>
                  </h3>
                  <div className="space-y-2">
                    {nearbyFacilities.slice(0, 4).map((nf) => (
                      <div
                        key={nf.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E3ECF7] bg-[#F7F8FA] px-3.5 py-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectFacility(nf.slug)}
                          className="min-w-0 flex-1 text-left hover:text-[#F97316]"
                        >
                          <p className="truncate text-xs font-bold text-[#0F1E3D]">
                            {displayLang === "hi" ? nf.nameHi : nf.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {nf.distanceKm.toFixed(1)} km
                            {nf.hasEmergency ? " · 24×7 Emergency" : ""}
                            {nf.hasBloodBank ? " · Blood Bank" : ""}
                          </p>
                        </button>
                        <Link
                          href={`/hospital/${nf.slug}`}
                          aria-label={`Full page for ${nf.name}`}
                          className="shrink-0 rounded-full p-1.5 text-slate-500 hover:bg-[#E3ECF7] hover:text-[#0F1E3D]"
                        >
                          <ArrowUpRight className="size-4" aria-hidden="true" />
                        </Link>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {/* Provenance Footer */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600">
                <p>
                  {facility.hfrId ? (
                    <>
                      <strong className="text-[#0F1E3D]">HFR ID:</strong>{" "}
                      {facility.hfrId} ·{" "}
                    </>
                  ) : null}
                  <strong className="text-[#0F1E3D]">Source:</strong>{" "}
                  {facility.provenance.source} ({facility.provenance.license})
                </p>
                <p>
                  Always call emergency numbers directly before travelling during
                  critical emergencies.
                </p>
              </div>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
