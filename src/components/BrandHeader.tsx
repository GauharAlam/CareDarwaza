"use client";

import * as React from "react";
import { PhoneCall } from "lucide-react";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import type { DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export interface BrandHeaderProps {
  displayLang: DisplayLang;
  onDisplayLangChange: (lang: DisplayLang) => void;
}

const LANG_OPTIONS: ReadonlyArray<{
  value: DisplayLang;
  label: string;
  ariaLabel: string;
}> = [
  { value: "both", label: "EN + हिं", ariaLabel: "Bilingual English and Hindi" },
  { value: "en", label: "EN", ariaLabel: "English only" },
  { value: "hi", label: "हिंदी", ariaLabel: "Hindi only" },
];

export function BrandHeader({
  displayLang,
  onDisplayLangChange,
}: BrandHeaderProps) {
  return (
    <header className="relative z-20 mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
      <a
        href="#top"
        className="group flex min-w-0 items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 rounded-xl"
      >
        <svg
          width="42"
          height="42"
          viewBox="0 0 44 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="shrink-0 drop-shadow-sm transition-transform duration-200 group-hover:scale-[1.03]"
        >
          {/* Outer Navy Frame / Doorway Portal */}
          <rect width="44" height="44" rx="12" fill="#0F1E3D" />
          {/* Subtle inner arch representing Darwaza (Doorway) */}
          <path
            d="M11 35V19C11 12.925 15.925 8 22 8C28.075 8 33 12.925 33 19V35"
            stroke="#E3ECF7"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.9"
          />
          {/* Open Door Leaf Accent */}
          <path
            d="M11 35L17.5 31.8V19C17.5 16.515 19.515 14.5 22 14.5"
            stroke="#FDBA74"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.7"
          />
          {/* Coral Threshold */}
          <path
            d="M9 35.5H35"
            stroke="#F97316"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Warm Coral Medical Cross inside the Doorway */}
          <path
            d="M22 17V29M16 23H28"
            stroke="#F97316"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
        </svg>

        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-xl font-bold leading-tight tracking-tight text-[#0F1E3D] sm:text-2xl">
              {SITE_COPY.brandName}
            </span>
            {displayLang !== "en" ? (
              <span
                lang="hi"
                className="font-devanagari hidden text-xs font-semibold leading-normal text-[#F97316] sm:inline"
              >
                केयर दरवाज़ा
              </span>
            ) : null}
          </div>
          <p className="truncate text-[10px] font-bold tracking-[0.16em] text-slate-600 sm:text-[11px]">
            {SITE_COPY.tagline}
          </p>
        </div>
      </a>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <a
          href="tel:108"
          className="hidden items-center gap-1.5 rounded-full border border-[#F43F5E]/30 bg-[#F43F5E]/10 px-3 py-1.5 text-xs font-bold leading-normal text-[#BE123C] transition-colors hover:bg-[#F43F5E]/20 md:inline-flex"
        >
          <PhoneCall className="size-3.5" aria-hidden="true" />
          <span>108 / 112</span>
        </a>

        <div
          role="group"
          aria-label="Language display mode"
          className="inline-flex items-center rounded-full border border-[#CBD5E1] bg-white p-1 shadow-xs"
        >
          {LANG_OPTIONS.map((opt) => {
            const active = displayLang === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                aria-label={opt.ariaLabel}
                onClick={() => onDisplayLangChange(opt.value)}
                lang={opt.value === "hi" ? "hi" : undefined}
                className={cn(
                  "overflow-visible whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-semibold leading-[1.45] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] sm:px-3",
                  opt.value !== "en" ? "font-devanagari" : "",
                  active
                    ? "bg-[#0F1E3D] text-white shadow-xs"
                    : "text-slate-600 hover:bg-[#E3ECF7] hover:text-[#0F1E3D]",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
