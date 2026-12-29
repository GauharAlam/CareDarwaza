import * as React from "react";
import { SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export interface BedSnapshotProps {
  totalBeds: number;
  icuBeds: number;
  ventilators: number;
  displayLang: DisplayLang;
}

/** The source leaves these blank for most hospitals, and blank is stored as 0. */
export function BedSnapshot({
  totalBeds,
  icuBeds,
  ventilators,
  displayLang,
}: BedSnapshotProps) {
  const hindiFont = displayLang === "hi" ? "font-devanagari" : "";
  const tiles = [
    { en: "Total beds", hi: "कुल बेड", count: totalBeds },
    { en: "ICU beds", hi: "आईसीयू बेड", count: icuBeds },
    { en: "Ventilators", hi: "वेंटिलेटर", count: ventilators },
  ];

  if (tiles.every((tile) => tile.count === 0)) {
    return (
      <p
        className={cn(
          "rounded-2xl border border-[#E3ECF7] bg-white px-4 py-3 text-sm leading-relaxed text-slate-600",
          hindiFont,
        )}
      >
        {pickText(SITE_COPY.bedsNotKnown, displayLang)}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-3">
      {tiles.map((tile) => (
        <div
          key={tile.en}
          className="flex flex-col items-center justify-end gap-1 rounded-2xl border border-[#E3ECF7] bg-white p-3 text-center shadow-xs sm:p-4"
        >
          <p
            className={cn(
              tile.count > 0
                ? "font-serif text-2xl font-bold text-[#0F1E3D] sm:text-3xl"
                : "text-sm font-medium text-slate-500",
              tile.count > 0 ? "" : hindiFont,
            )}
          >
            {tile.count > 0
              ? tile.count.toLocaleString("en-IN")
              : pickText(SITE_COPY.notKnown, displayLang)}
          </p>
          <p className={cn("text-xs font-semibold text-slate-600", hindiFont)}>
            {pickText(tile, displayLang)}
          </p>
        </div>
      ))}
    </div>
  );
}
