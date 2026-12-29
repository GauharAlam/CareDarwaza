import * as React from "react";
import {
  Activity,
  Baby,
  Droplets,
  HeartPulse,
  Siren,
  type LucideIcon,
} from "lucide-react";
import { splitCapabilities, type CapabilityKey } from "@/lib/facility-display";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { FacilitySummary } from "@/lib/validators";

const ICONS: Record<CapabilityKey, LucideIcon> = {
  emergency: Siren,
  icu: Activity,
  blood: Droplets,
  delivery: HeartPulse,
  sick_child: Baby,
  dialysis: Activity,
};

export interface ServiceListProps {
  facility: Pick<FacilitySummary, "capabilities">;
  displayLang: DisplayLang;
}

/** Lists the services we know about, and says plainly which ones we do not. */
export function ServiceList({ facility, displayLang }: ServiceListProps) {
  const { known, unknown } = splitCapabilities(facility);
  const hindiFont = displayLang === "hi" ? "font-devanagari" : "";

  if (known.length === 0) {
    return (
      <p className={cn("text-sm leading-relaxed text-slate-600", hindiFont)}>
        {pickText(SITE_COPY.servicesNotKnown, displayLang)}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-2">
        {known.map(({ key, label }) => {
          const Icon = ICONS[key];
          return (
            <li
              key={key}
              className="flex items-center gap-2 rounded-xl border border-[#14B8A6]/35 bg-[#14B8A6]/10 px-3 py-2 text-xs font-semibold leading-[1.45] text-[#0F766E]"
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className={hindiFont}>{pickText(label, displayLang)}</span>
            </li>
          );
        })}
      </ul>
      {unknown.length > 0 ? (
        <p className={cn("text-xs leading-relaxed text-slate-600", hindiFont)}>
          {pickText(SITE_COPY.otherServicesNotKnown, displayLang)}{" "}
          {unknown.map(({ label }) => pickText(label, displayLang)).join(", ")}
        </p>
      ) : null}
    </div>
  );
}
