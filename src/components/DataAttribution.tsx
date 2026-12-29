import * as React from "react";
import { cn } from "@/lib/utils";

/** Required by the licences of both hospital sources (GODL-India and ODbL). */
export function DataAttribution({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs leading-relaxed text-slate-600", className)}>
      Hospital data: data.gov.in (GODL-India) and{" "}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 hover:text-[#0F1E3D]"
      >
        © OpenStreetMap contributors
      </a>{" "}
      (ODbL)
    </p>
  );
}
