import * as React from "react";
import Link from "next/link";
import { Siren } from "lucide-react";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export function EmergencyLink({ displayLang }: { displayLang: DisplayLang }) {
  return (
    <Link
      href={
        displayLang === "both" ? "/emergency" : `/emergency?lang=${displayLang}`
      }
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#BE123C] px-3 py-2 text-xs font-bold leading-normal text-white transition-colors hover:bg-[#9F1239] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2"
    >
      <Siren className="size-3.5" aria-hidden="true" />
      <span className={cn(displayLang === "hi" && "font-devanagari")}>
        {pickText(SITE_COPY.emergencyLink, displayLang)}
      </span>
    </Link>
  );
}
