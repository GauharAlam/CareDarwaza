import * as React from "react";
import { Info } from "lucide-react";
import { listMissingInfo } from "@/lib/facility-display";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import type { DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export interface MissingInfoNoteProps {
  facility: Parameters<typeof listMissingInfo>[0];
  displayLang: DisplayLang;
}

/** One short note in place of a separate empty box for every unknown detail. */
export function MissingInfoNote({ facility, displayLang }: MissingInfoNoteProps) {
  const missing = listMissingInfo(facility);
  if (missing.length === 0) return null;
  const list = (lang: "en" | "hi") =>
    missing.map((item) => item[lang]).join(", ");
  const text = {
    en: `${SITE_COPY.missingInfo.en} ${list("en")}. ${SITE_COPY.askBeforeYouGo.en}`,
    hi: `${SITE_COPY.missingInfo.hi} ${list("hi")}। ${SITE_COPY.askBeforeYouGo.hi}`,
  };
  return (
    <div className="flex items-start gap-2.5 rounded-2xl border border-[#E3ECF7] bg-white px-4 py-3 text-sm leading-relaxed text-slate-600">
      <Info className="mt-0.5 size-4 shrink-0 text-[#0F766E]" aria-hidden="true" />
      <div>
        {displayLang !== "hi" ? <p>{text.en}</p> : null}
        {displayLang !== "en" ? (
          <p
            lang="hi"
            className={cn("font-devanagari", displayLang === "both" && "mt-1")}
          >
            {text.hi}
          </p>
        ) : null}
      </div>
    </div>
  );
}
