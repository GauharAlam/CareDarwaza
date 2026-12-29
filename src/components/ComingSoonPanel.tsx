"use client";

import * as React from "react";
import { ExternalLink, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COMING_SOON_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export interface ComingSoonPanelProps {
  mode: keyof typeof COMING_SOON_COPY;
  displayLang: DisplayLang;
}

/** Replaces the search form for a mode that has no data source yet. */
export function ComingSoonPanel({ mode, displayLang }: ComingSoonPanelProps) {
  const copy = COMING_SOON_COPY[mode];
  return (
    <div className="space-y-4 rounded-2xl border border-white/15 bg-[#1E3561]/70 p-5">
      <div className="space-y-2 text-sm leading-relaxed text-[#E3ECF7] sm:text-base">
        <p className={displayLang === "hi" ? "font-devanagari" : ""}>
          {pickText(copy.body, displayLang)}
        </p>
        {displayLang === "both" ? (
          <p lang="hi" className="font-devanagari text-sm text-[#FDBA74]">
            {copy.body.hi}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Button asChild className="rounded-full">
          <a href={copy.href} target="_blank" rel="noopener noreferrer">
            <span className={cn(displayLang === "hi" && "font-devanagari")}>
              {pickText(copy.linkLabel, displayLang)}
            </span>
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        </Button>
        {mode === "blood" ? (
          <Button asChild variant="pillDark" className="rounded-full">
            <a href="tel:104">
              <PhoneCall className="size-4" aria-hidden="true" />
              <span className={cn(displayLang === "hi" && "font-devanagari")}>
                {displayLang === "hi" ? "104 पर कॉल करें" : "Call 104"}
              </span>
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
