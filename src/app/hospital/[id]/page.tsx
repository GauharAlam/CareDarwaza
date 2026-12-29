import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Baby,
  BadgeCheck,
  Building2,
  Clock,
  Droplets,
  ExternalLink,
  HeartPulse,
  MapPin,
  Navigation,
  Phone,
  PhoneCall,
  ShieldCheck,
  Siren,
  Star,
  Stethoscope,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import {
  pickDialableNumber,
  safeJsonLdStringify,
  toSafeHttpUrl,
} from "@/lib/url-safety";
import { cn } from "@/lib/utils";
import {
  facilityIdParamSchema,
  type BloodComponentEnum,
} from "@/lib/validators";
import { DatabaseUnavailableError } from "@/server/repositories/demoFallback";
import { findFacilityDetail } from "@/server/repositories/facilitiesRepo";

export const dynamic = "force-dynamic";

const COMPONENT_DISPLAY: Record<
  BloodComponentEnum,
  { en: string; hi: string }
> = {
  WHOLE_BLOOD: { en: "Whole Blood", hi: "संपूर्ण रक्त" },
  PRBC: { en: "PRBC", hi: "पीआरबीसी" },
  PLATELETS: { en: "Platelets", hi: "प्लेटलेट्स" },
  PLASMA: { en: "Plasma", hi: "प्लाज़्मा" },
};

const STALE_THRESHOLD_MS = 6 * 60 * 60 * 1000;

function parseDisplayLang(raw: string | undefined): DisplayLang {
  if (raw === "en" || raw === "hi") return raw;
  return "both";
}

function formatIst(iso: string): string {
  return `${new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} IST`;
}

// Deduplicate lookup between generateMetadata and page render in one request
const loadFacilityDetail = React.cache(async (rawId: string) => {
  const parsed = facilityIdParamSchema.safeParse({ id: rawId });
  if (!parsed.success) {
    return { status: "invalid" as const };
  }
  try {
    const result = await findFacilityDetail(parsed.data.id);
    if (!result.data) {
      return { status: "missing" as const };
    }
    return { status: "ok" as const, result };
  } catch (err) {
    if (err instanceof DatabaseUnavailableError) {
      return { status: "unavailable" as const };
    }
    throw err;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const loaded = await loadFacilityDetail(id);

  if (loaded.status !== "ok" || !loaded.result.data) {
    return {
      title: "Hospital Not Found | CareDarwaza",
      description:
        "The requested healthcare facility could not be found on CareDarwaza.",
      robots: { index: false, follow: true },
    };
  }

  const { facility } = loaded.result.data;
  const capabilityTags = [
    facility.capabilities.hasEmergency ? "24x7 Emergency" : null,
    facility.capabilities.hasIcu ? `ICU (${facility.icuBeds} beds)` : null,
    facility.capabilities.hasBloodBank ? "Blood Bank" : null,
    facility.ayushmanEmpaneled ? "PM-JAY / Ayushman" : null,
  ]
    .filter((tag): tag is string => Boolean(tag))
    .join(", ");

  const title = `${facility.name} (${facility.nameHi}) — ${facility.district}, ${facility.state} | CareDarwaza`;
  const description = `${facility.name} (${facility.nameHi}) in ${facility.city}, ${facility.district}, ${facility.state} ${facility.pincode}. ${capabilityTags || "Verified healthcare facility"}. Emergency contact, live blood stock & linked registered doctors.`;

  return {
    title,
    description,
    alternates: {
      canonical: `/hospital/${facility.slug}`,
    },
    openGraph: {
      title,
      description,
      type: "website",
      locale: "en_IN",
      alternateLocale: ["hi_IN"],
      siteName: "CareDarwaza",
    },
  };
}

export default async function HospitalDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const [{ id }, resolvedSearch] = await Promise.all([params, searchParams]);
  const displayLang = parseDisplayLang(resolvedSearch.lang);
  const loaded = await loadFacilityDetail(id);

  if (loaded.status === "invalid" || loaded.status === "missing") {
    notFound();
  }

  if (loaded.status === "unavailable") {
    return (
      <div className="min-h-screen bg-[#F7F8FA] px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl rounded-3xl border border-[#F43F5E]/25 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-[#F43F5E]/10 text-[#BE123C]">
            <AlertTriangle className="size-6" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[#0F1E3D]">
            Directory temporarily unavailable
          </h1>
          <p
            lang="hi"
            className="font-devanagari mt-1 text-sm font-medium text-[#C2410C]"
          >
            निर्देशिका अस्थायी रूप से अनुपलब्ध है।
          </p>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Our hospital database could not be reached right now. For urgent
            medical emergencies anywhere in India, call 108 or 112 directly.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button asChild variant="destructive" className="rounded-full">
              <a href="tel:108">
                <PhoneCall className="size-4" aria-hidden="true" />
                <span>Call 108 Ambulance</span>
              </a>
            </Button>
            <Button asChild variant="outline" className="rounded-full">
              <Link href="/">
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Back to home</span>
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const { result } = loaded;
  const detail = result.data!;
  const { facility, bloodInventory, doctors, nearbyFacilities } = detail;
  const nowMs = Date.now();

  const capabilities = [
    {
      key: "emergency",
      labelEn: "24×7 Emergency",
      labelHi: "24×7 आपातकालीन",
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
    {
      key: "24x7",
      labelEn: "Open 24×7",
      labelHi: "24×7 खुला",
      enabled: facility.capabilities.is24x7,
      Icon: Clock,
    },
    {
      key: "abdm",
      labelEn: "ABDM Integrated",
      labelHi: "ABDM एकीकृत",
      enabled: facility.abdmIntegrated,
      Icon: ShieldCheck,
    },
  ];

  const emergencyDial = pickDialableNumber(facility.emergencyPhone);
  const phoneDial = pickDialableNumber(facility.phone);
  const primaryDial = emergencyDial ?? phoneDial;

  // Schema.org Hospital JSON-LD structured data
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Hospital",
    name: facility.name,
    alternateName: facility.nameHi,
    ...(primaryDial ? { telephone: primaryDial.label } : {}),
    url: toSafeHttpUrl(facility.website) ?? `/hospital/${facility.slug}`,
    identifier: facility.hfrId ?? facility.id,
    address: {
      "@type": "PostalAddress",
      streetAddress: facility.addressEn,
      addressLocality: facility.city,
      addressRegion: facility.state,
      postalCode: facility.pincode,
      addressCountry: "IN",
    },
    ...(facility.locationApproximate
      ? {}
      : {
          geo: {
            "@type": "GeoCoordinates",
            latitude: facility.latitude,
            longitude: facility.longitude,
          },
        }),
    medicalSpecialty: facility.specialties,
    availableService: capabilities
      .filter((c) => c.enabled)
      .map((c) => ({
        "@type": "MedicalProcedure",
        name: c.labelEn,
      })),
    ...(facility.capabilities.is24x7
      ? { openingHours: "Mo-Su 00:00-23:59" }
      : {}),
  };

  const directionsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    // An approximate pin would send people to the wrong place: search by address.
    facility.locationApproximate
      ? [
          facility.name,
          facility.addressEn,
          facility.district,
          facility.state,
          facility.pincode,
        ].join(", ")
      : `${facility.latitude},${facility.longitude}`,
  )}`;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F7F8FA]">
      {/* Safe JSON-LD injection */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: safeJsonLdStringify(jsonLd),
        }}
      />

      {/* Top Navigation Bar */}
      <header className="border-b border-[#E3ECF7] bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-[#F7F8FA] px-3 py-1.5 text-xs font-semibold leading-[1.45] text-[#0F1E3D] transition-colors hover:bg-[#E3ECF7]"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {displayLang === "hi"
                  ? "निर्देशिका पर वापस"
                  : displayLang === "en"
                    ? "Back to directory"
                    : "Directory / निर्देशिका"}
              </span>
            </Link>
            <span className="hidden font-serif text-base font-bold text-[#0F1E3D] sm:inline">
              {SITE_COPY.brandName}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <nav
              aria-label="Language toggle"
              className="inline-flex items-center rounded-full border border-[#CBD5E1] bg-white p-0.5 text-[11px] font-semibold"
            >
              {(
                [
                  { code: "both", label: "EN+हिं" },
                  { code: "en", label: "EN" },
                  { code: "hi", label: "हिंदी" },
                ] as const
              ).map((opt) => (
                <Link
                  key={opt.code}
                  href={
                    opt.code === "both"
                      ? `/hospital/${facility.slug}`
                      : `/hospital/${facility.slug}?lang=${opt.code}`
                  }
                  className={cn(
                    "rounded-full px-2.5 py-1 leading-[1.45] transition-colors",
                    opt.code !== "en" ? "font-devanagari" : "",
                    displayLang === opt.code
                      ? "bg-[#0F1E3D] text-white"
                      : "text-slate-600 hover:bg-[#E3ECF7] hover:text-[#0F1E3D]",
                  )}
                >
                  {opt.label}
                </Link>
              ))}
            </nav>

            <a
              href="tel:108"
              className="hidden items-center gap-1.5 rounded-full border border-[#F43F5E]/30 bg-[#F43F5E]/10 px-3 py-1.5 text-xs font-bold text-[#BE123C] hover:bg-[#F43F5E]/20 sm:inline-flex"
            >
              <PhoneCall className="size-3.5" aria-hidden="true" />
              <span>108 / 112</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 pb-16 sm:space-y-8 sm:px-6 sm:py-8 lg:px-8">
        {/* Hero Facility Banner */}
        <section className="overflow-hidden rounded-3xl bg-[#0F1E3D] text-white shadow-xl">
          <div className="space-y-5 p-6 sm:p-8 lg:p-10">
            <div className="flex flex-wrap items-center gap-2">
              {facility.isVerified ? (
                <Badge className="border-[#14B8A6]/40 bg-[#14B8A6]/20 text-[#5EEAD4]">
                  <BadgeCheck className="size-3.5" aria-hidden="true" />
                  <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                    {pickText(SITE_COPY.verified, displayLang)}
                  </span>
                </Badge>
              ) : null}
              {facility.capabilities.hasEmergency ? (
                <Badge className="border-[#F43F5E]/40 bg-[#F43F5E]/20 text-[#FECDD3]">
                  <Siren className="size-3.5" aria-hidden="true" />
                  <span>
                    {displayLang === "hi" ? "24×7 आपातकालीन" : "24×7 Emergency"}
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
              {result.source === "demo" ? (
                <Badge className="border-[#FDBA74]/40 bg-[#F97316]/20 text-[#FDBA74]">
                  {displayLang === "en"
                    ? "Demo"
                    : displayLang === "hi"
                      ? "डेमो"
                      : "Demo / डेमो"}
                </Badge>
              ) : null}
            </div>

            <div className="space-y-2">
              <h1 className="font-serif text-2xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
                {displayLang === "hi" ? (
                  <span lang="hi" className="font-devanagari leading-[1.35]">
                    {facility.nameHi}
                  </span>
                ) : (
                  facility.name
                )}
              </h1>
              {displayLang !== "en" ? (
                <p
                  lang={displayLang === "hi" ? "en" : "hi"}
                  className={cn(
                    "text-base font-medium leading-[1.55] text-[#FDBA74] sm:text-lg",
                    displayLang === "both" ? "font-devanagari" : "",
                  )}
                >
                  {displayLang === "hi" ? facility.name : facility.nameHi}
                </p>
              ) : null}
              {facility.taglineEn || facility.taglineHi ? (
                <p className="max-w-2xl text-sm leading-relaxed text-[#CBD5E1]">
                  {displayLang === "hi" && facility.taglineHi
                    ? facility.taglineHi
                    : facility.taglineEn ?? facility.taglineHi}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs leading-relaxed text-[#E3ECF7] sm:text-sm">
              <span className="inline-flex items-start gap-1.5">
                <MapPin
                  className="mt-0.5 size-4 shrink-0 text-[#FDBA74]"
                  aria-hidden="true"
                />
                <span>
                  {displayLang === "hi" ? facility.addressHi : facility.addressEn}{" "}
                  · {facility.district}, {facility.state} — {facility.pincode}
                </span>
              </span>
              {facility.hfrId ? (
                <span className="rounded-full bg-[#1E3561] px-2.5 py-0.5 font-mono text-xs text-[#CBD5E1]">
                  HFR: {facility.hfrId}
                </span>
              ) : null}
            </div>

            {facility.locationApproximate ? (
              <p
                className={cn(
                  "max-w-2xl rounded-xl border border-[#FDBA74]/30 bg-[#1E3561]/80 px-3 py-2 text-xs leading-relaxed text-[#FDBA74] sm:text-sm",
                  displayLang === "hi" ? "font-devanagari" : "",
                )}
              >
                {pickText(SITE_COPY.approximateLocationNote, displayLang)}
              </p>
            ) : null}

            {/* Emergency & Action CTAs */}
            <div className="flex flex-wrap gap-2.5 pt-1">
              {emergencyDial ? (
                <Button asChild variant="destructive" className="rounded-full">
                  <a href={emergencyDial.href}>
                    <Siren className="size-4" aria-hidden="true" />
                    <span>Emergency: {emergencyDial.label}</span>
                  </a>
                </Button>
              ) : null}
              {phoneDial ? (
                <Button asChild className="rounded-full">
                  <a href={phoneDial.href}>
                    <Phone className="size-4" aria-hidden="true" />
                    <span>
                      {displayLang === "hi" ? "कॉल करें: " : "Call: "}
                      {phoneDial.label}
                    </span>
                  </a>
                </Button>
              ) : emergencyDial ? null : (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-[#CBD5E1]",
                    displayLang === "hi" ? "font-devanagari" : "",
                  )}
                >
                  {pickText(SITE_COPY.phoneUnavailable, displayLang)}
                </span>
              )}
              <Button asChild variant="pillDark" className="rounded-full">
                <a
                  href={directionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation className="size-4" aria-hidden="true" />
                  <span>
                    {displayLang === "hi" ? "दिशा-निर्देश" : "Directions"}
                  </span>
                </a>
              </Button>
              {toSafeHttpUrl(facility.website) ? (
                <Button asChild variant="pillDark" className="rounded-full">
                  <a
                    href={toSafeHttpUrl(facility.website)!}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>Website</span>
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                </Button>
              ) : null}
            </div>
          </div>
        </section>

        {result.degraded ? (
          <p className="inline-flex w-full items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800 sm:text-sm">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {displayLang === "hi"
                ? "यह पृष्ठ वैकल्पिक डेटा स्रोत से दिखाया जा रहा है।"
                : "Serving degraded fallback data while an upstream service recovers."}
            </span>
          </p>
        ) : null}

        {/* Capacity Snapshot */}
        <section
          aria-label="Hospital bed capacity"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4"
        >
          <div className="rounded-2xl border border-[#E3ECF7] bg-white p-4 text-center shadow-xs">
            <p className="font-serif text-3xl font-bold text-[#0F1E3D]">
              {facility.totalBeds.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {displayLang === "hi" ? "कुल बेड" : "Total Beds"}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E3ECF7] bg-white p-4 text-center shadow-xs">
            <p className="font-serif text-3xl font-bold text-[#0F766E]">
              {facility.icuBeds.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {displayLang === "hi" ? "आईसीयू बेड" : "ICU Beds"}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E3ECF7] bg-white p-4 text-center shadow-xs">
            <p className="font-serif text-3xl font-bold text-[#0F1E3D]">
              {facility.ventilators.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {displayLang === "hi" ? "वेंटिलेटर" : "Ventilators"}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E3ECF7] bg-white p-4 text-center shadow-xs">
            <p className="inline-flex items-center justify-center gap-1 font-serif text-3xl font-bold text-[#F97316]">
              {facility.rating !== null ? (
                <>
                  <span>{facility.rating.toFixed(1)}</span>
                  <Star className="size-5 fill-[#F97316] text-[#F97316]" aria-hidden="true" />
                </>
              ) : (
                <span>{doctors.length}</span>
              )}
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {facility.rating !== null
                ? displayLang === "hi"
                  ? "रेटिंग"
                  : "Rating"
                : displayLang === "hi"
                  ? "पंजीकृत डॉक्टर"
                  : "Linked Doctors"}
            </p>
          </div>
        </section>

        {/* Capability Matrix + Specialties & Schemes */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-3xl border border-[#E3ECF7] bg-white p-6 shadow-xs lg:col-span-7">
            <h2 className="mb-4 flex items-center gap-2 font-serif text-xl font-semibold text-[#0F1E3D]">
              <Building2 className="size-5 text-[#F97316]" aria-hidden="true" />
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {displayLang === "hi"
                  ? "उपलब्ध सेवाएँ और सुविधाएँ"
                  : "Clinical Capability Matrix"}
              </span>
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {capabilities.map(({ key, labelEn, labelHi, enabled, Icon }) => (
                <div
                  key={key}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-[1.45]",
                    enabled
                      ? "border-[#14B8A6]/35 bg-[#14B8A6]/10 text-[#0F766E]"
                      : "border-slate-200 bg-slate-50 text-slate-400",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {displayLang === "hi" ? labelHi : labelEn}
                    </span>
                  </span>
                  <span className="text-[11px] font-bold">
                    {enabled
                      ? displayLang === "hi"
                        ? "उपलब्ध"
                        : "Yes"
                      : displayLang === "hi"
                        ? "नहीं"
                        : "No"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-5 rounded-3xl border border-[#E3ECF7] bg-white p-6 shadow-xs lg:col-span-5">
            <div>
              <h2 className="mb-3 font-serif text-lg font-semibold text-[#0F1E3D]">
                {displayLang === "hi" ? "विशेषज्ञताएँ" : "Specialties"}
              </h2>
              {facility.specialties.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {facility.specialties.map((spec) => (
                    <Badge key={spec} variant="accentSoft">
                      {spec}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  {displayLang === "hi"
                    ? "सूचीबद्ध नहीं"
                    : "General medical care"}
                </p>
              )}
            </div>

            <div className="border-t border-[#E3ECF7] pt-4">
              <h2 className="mb-3 font-serif text-lg font-semibold text-[#0F1E3D]">
                {displayLang === "hi"
                  ? "पंजीकृत योजनाएँ"
                  : "Empaneled Health Schemes"}
              </h2>
              {facility.schemes.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {facility.schemes.map((scheme) => (
                    <Badge key={scheme} variant="verified">
                      {scheme}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  {displayLang === "hi"
                    ? "केंद्र पर योजना पात्रता की पुष्टि करें।"
                    : "Confirm scheme eligibility at hospital desk."}
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Live Blood Stock Section */}
        <section className="rounded-3xl border border-[#E3ECF7] bg-white p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-[#0F1E3D]">
              <Droplets className="size-5 text-[#F43F5E]" aria-hidden="true" />
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {displayLang === "hi"
                  ? "लाइव रक्त स्टॉक उपलब्धता"
                  : "Live Blood Bank Stock"}
              </span>
            </h2>
            <Badge variant="emergency">{bloodInventory.length} entries</Badge>
          </div>

          {bloodInventory.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F7F8FA] px-4 py-6 text-center text-sm text-slate-600">
              {displayLang === "hi"
                ? "इस अस्पताल के लिए वर्तमान में कोई रक्त स्टॉक प्रविष्टि उपलब्ध नहीं है। कृपया सीधे कॉल करें।"
                : "No blood stock rows are currently reported for this facility. Call directly to confirm availability."}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {bloodInventory.map((stk, idx) => {
                const isStale =
                  nowMs - new Date(stk.lastUpdatedAt).getTime() >
                  STALE_THRESHOLD_MS;
                const comp = COMPONENT_DISPLAY[stk.component];
                return (
                  <div
                    key={`${stk.bloodCentreId}-${stk.bloodGroup}-${stk.component}-${idx}`}
                    className="flex flex-col justify-between gap-2 rounded-2xl border border-[#E3ECF7] bg-[#F7F8FA] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="inline-flex min-w-11 shrink-0 items-center justify-center rounded-xl bg-[#F43F5E] px-2 py-1.5 text-sm font-extrabold text-white">
                          {stk.label}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#0F1E3D]">
                            {displayLang === "hi" ? comp.hi : comp.en}
                            {stk.componentSubtype
                              ? ` (${stk.componentSubtype})`
                              : ""}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {displayLang === "hi"
                              ? stk.bloodCentreNameHi
                              : stk.bloodCentreName}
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

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" aria-hidden="true" />
                        <span>{formatIst(stk.lastUpdatedAt)}</span>
                      </span>
                      {isStale ? (
                        <span className="font-semibold text-amber-700">
                          {pickText(SITE_COPY.staleWarning, displayLang)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Linked Registered Doctors */}
        <section className="rounded-3xl border border-[#E3ECF7] bg-white p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-[#0F1E3D]">
              <Stethoscope className="size-5 text-[#0F1E3D]" aria-hidden="true" />
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {displayLang === "hi"
                  ? "संबद्ध पंजीकृत डॉक्टर"
                  : "Linked Registered Doctors"}
              </span>
            </h2>
            <Badge variant="accentSoft">{doctors.length}</Badge>
          </div>

          {doctors.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F7F8FA] px-4 py-6 text-center text-sm text-slate-600">
              {displayLang === "hi"
                ? "इस अस्पताल से अभी कोई डॉक्टर प्रोफ़ाइल लिंक नहीं है।"
                : "No linked NMC/SMC doctor profiles are listed yet for this facility."}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {doctors.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[#E3ECF7] bg-[#F7F8FA] p-4"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-serif text-base font-semibold text-[#0F1E3D]">
                      {displayLang === "hi" && doc.fullNameHi
                        ? doc.fullNameHi
                        : doc.fullName}
                    </p>
                    {displayLang === "both" && doc.fullNameHi ? (
                      <p
                        lang="hi"
                        className="font-devanagari text-xs text-slate-600"
                      >
                        {doc.fullNameHi}
                      </p>
                    ) : null}
                    <p className="text-xs font-semibold text-[#0F766E]">
                      {displayLang === "hi" && doc.specialtyHi
                        ? doc.specialtyHi
                        : doc.specialty}
                      {doc.roleEn ? ` · ${displayLang === "hi" && doc.roleHi ? doc.roleHi : doc.roleEn}` : ""}
                    </p>
                    <p className="font-mono text-[11px] text-slate-600">
                      {doc.councilCode} · {doc.registrationNumber}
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
          )}
        </section>

        {/* Nearby Emergency Alternatives */}
        {nearbyFacilities.length > 0 ? (
          <section className="rounded-3xl border border-[#E3ECF7] bg-white p-6 shadow-xs">
            <h2 className="mb-4 flex items-center gap-2 font-serif text-xl font-semibold text-[#0F1E3D]">
              <Siren className="size-5 text-[#F43F5E]" aria-hidden="true" />
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {displayLang === "hi"
                  ? "निकटतम वैकल्पिक अस्पताल"
                  : "Nearby Emergency Alternatives"}
              </span>
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {nearbyFacilities.map((nf) => (
                <Link
                  key={nf.id}
                  href={`/hospital/${nf.slug}`}
                  className="group flex flex-col justify-between gap-2 rounded-2xl border border-[#E3ECF7] bg-[#F7F8FA] p-4 transition-all hover:border-[#14B8A6]/60 hover:bg-white hover:shadow-sm"
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-serif text-sm font-semibold leading-snug text-[#0F1E3D] group-hover:text-[#F97316]">
                        {displayLang === "hi" ? nf.nameHi : nf.name}
                      </p>
                      <ArrowUpRight
                        className="size-4 shrink-0 text-slate-400 group-hover:text-[#F97316]"
                        aria-hidden="true"
                      />
                    </div>
                    {displayLang === "both" ? (
                      <p
                        lang="hi"
                        className="font-devanagari text-[11px] text-slate-600"
                      >
                        {nf.nameHi}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-[#0F766E]">
                      {nf.distanceKm.toFixed(1)} km
                    </span>
                    {nf.isVerified ? (
                      <Badge variant="verified">Verified</Badge>
                    ) : null}
                    {nf.hasEmergency ? (
                      <Badge variant="emergency">Emergency</Badge>
                    ) : null}
                    {nf.hasBloodBank ? (
                      <Badge variant="accentSoft">Blood Bank</Badge>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* Provenance & Disclaimer */}
        <section className="rounded-2xl border border-slate-200 bg-white px-5 py-4 text-xs leading-relaxed text-slate-600">
          <p>
            <strong className="text-[#0F1E3D]">Data source:</strong>{" "}
            {facility.provenance.source}
            {facility.provenance.sourceDatasetId
              ? ` (${facility.provenance.sourceDatasetId})`
              : ""}{" "}
            · <strong className="text-[#0F1E3D]">License:</strong>{" "}
            {facility.provenance.license} ·{" "}
            <strong className="text-[#0F1E3D]">Ingested:</strong>{" "}
            {formatIst(facility.provenance.ingestedAt)}
          </p>
          <p className="mt-1">
            Always call emergency numbers directly before travelling during
            critical medical emergencies. CareDarwaza displays registry and
            availability snapshots for public discovery only.
          </p>
        </section>
      </main>

      {/* Emergency Helplines Footer */}
      <footer className="border-t border-[#E3ECF7] bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="space-y-1">
            <p className="font-serif text-base font-semibold text-[#0F1E3D]">
              {pickText(SITE_COPY.helplineTitle, displayLang)}
            </p>
            <p className="text-xs text-slate-600">
              CareDarwaza · Public Healthcare Discovery Platform
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { code: "108", label: "Ambulance" },
              { code: "112", label: "Emergency" },
              { code: "104", label: "Health & Blood" },
            ].map((hl) => (
              <a
                key={hl.code}
                href={`tel:${hl.code}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#F43F5E]/25 bg-[#F43F5E]/10 px-3 py-1.5 text-xs font-bold text-[#BE123C] transition-colors hover:bg-[#F43F5E]/20"
              >
                <PhoneCall className="size-3.5" aria-hidden="true" />
                <span>
                  {hl.code} · {hl.label}
                </span>
              </a>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
