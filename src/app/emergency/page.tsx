import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Droplets, PhoneCall } from "lucide-react";
import { DataAttribution } from "@/components/DataAttribution";
import { EmergencyFinder } from "@/components/EmergencyFinder";
import { EMERGENCY_COPY, EMERGENCY_HELPLINES } from "@/lib/i18n/dictionary";
import {
  pickText,
  type BilingualText,
  type DisplayLang,
} from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Medical Emergency: Call 112 or 108, Find Nearest Hospital | CareDarwaza",
  description:
    "One-tap calls to 112 and 108, other Indian health helplines, and hospitals near you. आपात स्थिति में 112 या 108 पर कॉल करें और पास का अस्पताल खोजें।",
  alternates: { canonical: "/emergency" },
};

const LANG_OPTIONS: ReadonlyArray<{ code: DisplayLang; label: string }> = [
  { code: "both", label: "EN+हिं" },
  { code: "en", label: "EN" },
  { code: "hi", label: "हिंदी" },
];

/** One line per language, so nobody has to change a setting to read it. */
function DualText({
  text,
  displayLang,
  hindiClassName,
}: {
  text: BilingualText;
  displayLang: DisplayLang;
  hindiClassName?: string;
}) {
  return (
    <>
      {displayLang !== "hi" ? <span className="block">{text.en}</span> : null}
      {displayLang !== "en" ? (
        <span
          lang="hi"
          className={cn(
            "font-devanagari block leading-[1.5]",
            displayLang === "both" && hindiClassName,
          )}
        >
          {text.hi}
        </span>
      ) : null}
    </>
  );
}

function BigCallLink({
  number,
  title,
  note,
  displayLang,
  className,
}: {
  number: string;
  title: BilingualText;
  note: BilingualText;
  displayLang: DisplayLang;
  className: string;
}) {
  return (
    <a
      href={`tel:${number}`}
      className={cn(
        "flex items-center gap-4 rounded-2xl p-5 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FDBA74]",
        className,
      )}
    >
      <PhoneCall className="size-8 shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-2xl font-extrabold leading-tight sm:text-3xl">
          {pickText(title, displayLang)}
        </span>
        <span className="mt-1 block text-sm font-medium leading-snug">
          <DualText text={note} displayLang={displayLang} />
        </span>
      </span>
    </a>
  );
}

export default async function EmergencyPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string | string[] }>;
}) {
  const { lang } = await searchParams;
  const displayLang: DisplayLang = lang === "en" || lang === "hi" ? lang : "both";
  const langQuery = displayLang === "both" ? "" : `?lang=${displayLang}`;

  return (
    <div
      lang={displayLang === "hi" ? "hi" : "en"}
      className="min-h-screen bg-[#F7F8FA] pb-16"
    >
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3.5">
        <Link
          href={`/${langQuery}`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold leading-[1.45] text-[#0F1E3D] transition-colors hover:bg-[#E3ECF7]"
        >
          <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
          <span className={cn(displayLang === "hi" && "font-devanagari")}>
            {pickText(EMERGENCY_COPY.allHospitals, displayLang)}
          </span>
        </Link>
        <nav
          aria-label="Language toggle"
          className="inline-flex items-center rounded-full border border-[#CBD5E1] bg-white p-0.5 text-xs font-semibold"
        >
          {LANG_OPTIONS.map((opt) => (
            <Link
              key={opt.code}
              href={
                opt.code === "both" ? "/emergency" : `/emergency?lang=${opt.code}`
              }
              aria-current={displayLang === opt.code ? "true" : undefined}
              className={cn(
                "rounded-full px-2.5 py-1.5 leading-[1.45] transition-colors",
                opt.code !== "en" && "font-devanagari",
                displayLang === opt.code
                  ? "bg-[#0F1E3D] text-white"
                  : "text-slate-600 hover:bg-[#E3ECF7] hover:text-[#0F1E3D]",
              )}
            >
              {opt.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-8 px-4">
        <section className="space-y-5 rounded-3xl bg-[#0F1E3D] p-5 text-white shadow-xl sm:p-8">
          <h1 className="font-serif text-3xl font-semibold leading-tight sm:text-4xl">
            <DualText
              text={EMERGENCY_COPY.title}
              displayLang={displayLang}
              hindiClassName="mt-1 text-xl font-medium text-[#FDBA74] sm:text-2xl"
            />
          </h1>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <BigCallLink
              number="112"
              title={EMERGENCY_COPY.callMain}
              note={EMERGENCY_COPY.callMainNote}
              displayLang={displayLang}
              className="bg-[#BE123C] text-white hover:bg-[#9F1239]"
            />
            <BigCallLink
              number="108"
              title={EMERGENCY_COPY.callAmbulance}
              note={EMERGENCY_COPY.callAmbulanceNote}
              displayLang={displayLang}
              className="bg-white text-[#0F1E3D] hover:bg-[#E3ECF7]"
            />
          </div>
          <p className="text-sm leading-relaxed text-[#E3ECF7] sm:text-base">
            <DualText
              text={EMERGENCY_COPY.tellThem}
              displayLang={displayLang}
              hindiClassName="mt-1 text-[#FDBA74]"
            />
          </p>
        </section>

        <EmergencyFinder displayLang={displayLang} />

        <section className="space-y-3">
          <h2 className="font-serif text-2xl font-semibold leading-snug text-[#0F1E3D]">
            <DualText
              text={EMERGENCY_COPY.otherNumbers}
              displayLang={displayLang}
              hindiClassName="text-base font-medium text-[#C2410C]"
            />
          </h2>
          <ul className="divide-y divide-[#E3ECF7] overflow-hidden rounded-2xl border border-[#E3ECF7] bg-white">
            {EMERGENCY_HELPLINES.map((line) => (
              <li key={line.number}>
                <a
                  href={`tel:${line.number}`}
                  className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-[#F7F8FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#F97316]"
                >
                  <span className="min-w-0 flex-1 text-sm leading-relaxed text-slate-700">
                    <DualText text={line.label} displayLang={displayLang} />
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-2 text-base font-bold text-[#BE123C]">
                    <PhoneCall className="size-4" aria-hidden="true" />
                    {line.display}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <Link
            href={`/?mode=blood${displayLang === "both" ? "" : `&lang=${displayLang}`}`}
            className="inline-flex items-center gap-2 rounded-full border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-semibold text-[#0F1E3D] transition-colors hover:bg-[#E3ECF7]"
          >
            <Droplets className="size-4 text-[#BE123C]" aria-hidden="true" />
            <span className={cn(displayLang === "hi" && "font-devanagari")}>
              {pickText(EMERGENCY_COPY.needBlood, displayLang)}
            </span>
          </Link>
        </section>
        <DataAttribution />
      </main>
    </div>
  );
}
