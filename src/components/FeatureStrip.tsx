"use client";

import * as React from "react";
import { Droplets, MapPin, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FEATURE_PILLARS, SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { DiscoveryMode } from "@/lib/validators";

export interface FeatureStripProps {
  displayLang: DisplayLang;
  comingSoonModes: ReadonlyArray<DiscoveryMode>;
}

const ACCENT_STYLES = {
  teal: {
    Icon: MapPin,
    ring: "bg-[#14B8A6]/12 text-[#0F766E] border-[#14B8A6]/25",
  },
  crimson: {
    Icon: Droplets,
    ring: "bg-[#F43F5E]/12 text-[#BE123C] border-[#F43F5E]/25",
  },
  coral: {
    Icon: ShieldCheck,
    ring: "bg-[#F97316]/12 text-[#C2410C] border-[#F97316]/25",
  },
} as const;

export function FeatureStrip({
  displayLang,
  comingSoonModes,
}: FeatureStripProps) {
  return (
    <section
      aria-label="Platform pillars"
      className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-4 px-4 sm:px-6 md:grid-cols-3 lg:px-8"
    >
      {FEATURE_PILLARS.map((pillar) => {
        const { Icon, ring } = ACCENT_STYLES[pillar.accent];
        return (
          <article
            key={pillar.id}
            className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[#E3ECF7] bg-white p-5 shadow-xs transition-shadow hover:shadow-md"
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className={cn(
                  "inline-flex size-10 shrink-0 items-center justify-center rounded-xl border",
                  ring,
                )}
              >
                <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </div>
              {pillar.id !== "grid" && comingSoonModes.includes(pillar.id) ? (
                <Badge variant="warning">
                  {pickText(SITE_COPY.comingSoon, displayLang)}
                </Badge>
              ) : null}
            </div>

            <div className="space-y-1.5">
              {displayLang !== "hi" ? (
                <h2 className="font-serif text-lg font-semibold leading-snug text-[#0F1E3D]">
                  {pillar.title.en}
                </h2>
              ) : null}
              {displayLang !== "en" ? (
                <h3
                  lang="hi"
                  className={cn(
                    "font-devanagari font-semibold leading-[1.45]",
                    displayLang === "hi"
                      ? "text-lg text-[#0F1E3D]"
                      : "text-sm text-[#C2410C]",
                  )}
                >
                  {pillar.title.hi}
                </h3>
              ) : null}
            </div>

            <p
              lang={displayLang === "hi" ? "hi" : undefined}
              className={cn(
                "text-sm leading-relaxed text-slate-600",
                displayLang === "hi" ? "font-devanagari" : "",
              )}
            >
              {displayLang === "hi"
                ? pillar.description.hi
                : pillar.description.en}
            </p>
          </article>
        );
      })}
    </section>
  );
}
