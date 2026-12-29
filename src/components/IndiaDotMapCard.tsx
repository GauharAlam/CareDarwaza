"use client";

import * as React from "react";
import { AlertTriangle, Loader2, RotateCcw, X } from "lucide-react";
import { getIndiaSilhouetteDots } from "@/lib/geo/india-silhouette";
import { MAP_REGION_PRESETS, SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { ApiMeta, DiscoveryMode, MapGridCellDto } from "@/lib/validators";

export interface IndiaDotMapCardProps {
  displayLang: DisplayLang;
  mode: DiscoveryMode;
  cells: ReadonlyArray<MapGridCellDto>;
  isLoading?: boolean;
  isFetching?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  meta?: ApiMeta | null;
  selectedCellId: string | null;
  onSelectCell: (cellId: string | null) => void;
  activeRegionId: string;
  onRegionChange: (regionId: string) => void;
}

const MAP_PADDING = 10;
const CELL_LAT_DEG = 25 / 110.574;

interface ProjectedTarget {
  cell: MapGridCellDto;
  x: number;
  y: number;
  populated: boolean;
  hasBlood: boolean;
}

/**
 * One hue from dim to bright, checked for contrast on the card background.
 * Dots keep one size: sizing them by count made neighbours cover each other.
 */
const DENSITY_STEPS = [
  { min: 1, label: "1–4", color: "#2B6F80" },
  { min: 5, label: "5–24", color: "#2FA196" },
  { min: 25, label: "25–99", color: "#5EDCC8" },
  { min: 100, label: "100+", color: "#D5FFF5" },
] as const;
const BLOOD_COLOR = "#F43F5E";
const EMPTY_AREA_COLOR = "rgba(148, 179, 214, 0.2)";

function densityStep(count: number): number {
  let step = 0;
  DENSITY_STEPS.forEach(({ min }, index) => {
    if (count >= min) step = index;
  });
  return step;
}

function fillDots(
  ctx: CanvasRenderingContext2D,
  dots: Iterable<{ x: number; y: number }>,
  radius: number,
  color: string,
): void {
  ctx.beginPath();
  for (const { x, y } of dots) {
    ctx.moveTo(x + radius, y);
    ctx.arc(x, y, radius, 0, Math.PI * 2);
  }
  ctx.fillStyle = color;
  ctx.fill();
}

function projectCoord(
  lat: number,
  lng: number,
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number },
  width: number,
  height: number,
  padding: number,
): { x: number; y: number } {
  const usableW = Math.max(width - padding * 2, 10);
  const usableH = Math.max(height - padding * 2, 10);
  const cosMid = Math.cos((((bounds.minLat + bounds.maxLat) / 2) * Math.PI) / 180);

  const worldW = (bounds.maxLng - bounds.minLng) * cosMid;
  const worldH = bounds.maxLat - bounds.minLat;
  const scale = Math.min(usableW / worldW, usableH / worldH);

  const drawW = worldW * scale;
  const drawH = worldH * scale;
  const offsetX = padding + (usableW - drawW) / 2;
  const offsetY = padding + (usableH - drawH) / 2;

  const x = offsetX + (lng - bounds.minLng) * cosMid * scale;
  const y = offsetY + (bounds.maxLat - lat) * scale;
  return { x, y };
}

export function IndiaDotMapCard({
  displayLang,
  mode,
  cells,
  isLoading = false,
  isFetching = false,
  errorMessage = null,
  onRetry,
  meta = null,
  selectedCellId,
  onSelectCell,
  activeRegionId,
  onRegionChange,
}: IndiaDotMapCardProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = React.useState<{ width: number; height: number }>({
    width: 440,
    height: 410,
  });
  const [hoveredTarget, setHoveredTarget] = React.useState<{
    cell: MapGridCellDto;
    x: number;
    y: number;
  } | null>(null);

  const silhouette = React.useMemo(() => getIndiaSilhouetteDots(), []);

  const regionBounds = React.useMemo(() => {
    const preset =
      MAP_REGION_PRESETS.find((r) => r.id === activeRegionId) ??
      MAP_REGION_PRESETS[0]!;
    return {
      minLat: preset.minLat,
      maxLat: preset.maxLat,
      minLng: preset.minLng,
      maxLng: preset.maxLng,
    };
  }, [activeRegionId]);

  const selectedCellObj = React.useMemo(
    () => cells.find((c) => c.cellId === selectedCellId) ?? null,
    [cells, selectedCellId],
  );

  // Responsive ResizeObserver
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { visibleTargets, emptyDots, dotRadius } = React.useMemo(() => {
    const project = (lat: number, lng: number) =>
      projectCoord(
        lat,
        lng,
        regionBounds,
        size.width,
        size.height,
        MAP_PADDING,
      );
    const isOnCard = ({ x, y }: { x: number; y: number }) =>
      x > -8 && x < size.width + 8 && y > -8 && y < size.height + 8;

    const visible: ProjectedTarget[] = [];
    const populatedIds = new Set<string>();
    for (const cell of cells) {
      const hasBlood =
        cell.bloodBankCount > 0 || (cell.matchingBloodUnits ?? 0) > 0;
      const populated = cell.facilityCount > 0 || hasBlood;
      if (populated) populatedIds.add(cell.cellId);
      const p = project(cell.centerLat, cell.centerLng);
      if (isOnCard(p)) visible.push({ cell, ...p, populated, hasBlood });
    }

    // Neighbouring cell centres are this far apart, so dots can never touch.
    const spacing = Math.abs(project(20, 78).y - project(20 + CELL_LAT_DEG, 78).y);
    return {
      visibleTargets: visible,
      emptyDots: silhouette
        .filter(
          (dot) =>
            !populatedIds.has(dot.cellId) &&
            dot.lat >= regionBounds.minLat &&
            dot.lat <= regionBounds.maxLat &&
            dot.lng >= regionBounds.minLng &&
            dot.lng <= regionBounds.maxLng,
        )
        .map((dot) => project(dot.lat, dot.lng))
        .filter(isOnCard),
      dotRadius: Math.min(spacing * 0.43, 6),
    };
  }, [cells, silhouette, regionBounds, size.width, size.height]);

  // HiDPI canvas draw (+ pulse ring when a cell is selected)
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(size.height * dpr));
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    const populated = visibleTargets.filter((t) => t.populated);
    const byStep = DENSITY_STEPS.map((_, step) =>
      populated.filter((t) => densityStep(t.cell.facilityCount) === step),
    );
    const active = visibleTargets.find((t) => t.cell.cellId === selectedCellId);
    const hovered = visibleTargets.find(
      (t) => t.cell.cellId === hoveredTarget?.cell.cellId,
    );

    let rafId = 0;

    const strokeRing = (
      { x, y }: ProjectedTarget,
      radius: number,
      color: string,
      lineWidth: number,
    ) => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    };

    const drawFrame = (timestamp: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);

      fillDots(ctx, emptyDots, dotRadius * 0.75, EMPTY_AREA_COLOR);
      byStep.forEach((targets, step) => {
        fillDots(ctx, targets, dotRadius, DENSITY_STEPS[step]!.color);
      });
      if (mode === "blood") {
        fillDots(
          ctx,
          populated.filter((t) => t.hasBlood),
          dotRadius,
          BLOOD_COLOR,
        );
      }

      if (hovered) strokeRing(hovered, dotRadius + 3, "#FFFFFF", 1.5);
      if (active) {
        strokeRing(active, dotRadius + 4, "#F97316", 2);
        if (!prefersReducedMotion) {
          const phase = (timestamp / 1400) % 1;
          strokeRing(
            active,
            dotRadius + 5 + phase * 11,
            `rgba(249, 115, 22, ${((1 - phase) * 0.88).toFixed(3)})`,
            2,
          );
          rafId = window.requestAnimationFrame(drawFrame);
        }
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    size,
    visibleTargets,
    emptyDots,
    dotRadius,
    selectedCellId,
    hoveredTarget,
    mode,
  ]);

  const findNearestTarget = React.useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;

      // The dots are small, so accept a pointer that is merely close to one.
      let best: { target: ProjectedTarget; dist: number } | null = null;
      for (const target of visibleTargets) {
        if (!target.populated) continue;
        const dist = Math.hypot(target.x - mx, target.y - my);
        if (dist <= 16 && (!best || dist < best.dist)) best = { target, dist };
      }
      if (!best) return null;
      const { cell, x, y } = best.target;
      return { cell, x, y };
    },
    [visibleTargets],
  );

  const hospitalCount = cells.reduce((sum, cell) => sum + cell.facilityCount, 0);
  const areaCount = cells.filter((cell) => cell.facilityCount > 0).length;

  return (
    <aside
      aria-label="India 25 km healthcare dot-matrix map"
      className="relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-3xl bg-[#16294D] text-white shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-5 pt-5 pb-2 sm:px-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-lg font-semibold leading-snug tracking-tight text-white">
              {displayLang === "hi" ? (
                <span lang="hi" className="font-devanagari">
                  {SITE_COPY.mapTitle.hi}
                </span>
              ) : (
                SITE_COPY.mapTitle.en
              )}
            </h2>
            {isFetching || isLoading ? (
              <Loader2
                className="size-3.5 shrink-0 animate-spin text-[#5EEAD4]"
                aria-label="Updating map grid"
              />
            ) : null}
          </div>
          <p
            lang={displayLang === "hi" ? "hi" : undefined}
            className={cn(
              "mt-0.5 text-xs leading-relaxed text-[#CBD5E1]",
              displayLang === "hi" ? "font-devanagari" : "",
            )}
          >
            {pickText(SITE_COPY.mapSubtitle, displayLang)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {meta?.source === "demo" ? (
            <span className="rounded-full border border-[#FDBA74]/35 bg-[#F97316]/15 px-2 py-0.5 text-[10px] font-bold text-[#FDBA74]">
              {displayLang === "hi" ? "डेमो" : "Demo"}
            </span>
          ) : null}
          {selectedCellId ? (
            <button
              type="button"
              onClick={() => onSelectCell(null)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F97316] px-2.5 py-1 text-[11px] font-bold leading-normal text-white shadow-sm transition-colors hover:bg-[#EA580C]"
            >
              <X className="size-3" aria-hidden="true" />
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {displayLang === "hi" ? "हटाएँ" : "Clear"}
              </span>
            </button>
          ) : activeRegionId !== "all" ? (
            <button
              type="button"
              onClick={() => onRegionChange("all")}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1E3561] px-2.5 py-1 text-[11px] font-semibold text-[#E3ECF7] hover:bg-[#2A477E]"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              <span>{displayLang === "hi" ? "भारत" : "Reset"}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Region Quick-Jump Pills (incl. Lakshadweep & A&N) — wrap cleanly with zero clipping */}
      <div className="flex flex-wrap items-center gap-1.5 px-5 py-1.5 sm:px-6">
        {MAP_REGION_PRESETS.map((preset) => {
          const active = activeRegionId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onRegionChange(preset.id)}
              className={cn(
                "shrink-0 overflow-visible whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold leading-[1.45] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]",
                displayLang === "hi" ? "font-devanagari" : "",
                active
                  ? "bg-[#F97316] text-white"
                  : "bg-[#1E3561] text-[#CBD5E1] hover:bg-[#2A477E] hover:text-white",
              )}
            >
              {displayLang === "hi" ? preset.hi : preset.en}
            </button>
          );
        })}
      </div>

      {/* HiDPI Interactive Canvas */}
      <div
        ref={containerRef}
        className="relative mx-2 min-h-[300px] flex-1 sm:mx-3 sm:min-h-[350px]"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Interactive dot-matrix map of India including Jammu and Kashmir, Ladakh, Northeast states, Lakshadweep, and Andaman and Nicobar Islands showing how many hospitals each 25 km area has"
          className="block size-full cursor-pointer touch-manipulation"
          onPointerMove={(e) => {
            const found = findNearestTarget(e.clientX, e.clientY);
            setHoveredTarget(found);
          }}
          onPointerLeave={() => setHoveredTarget(null)}
          onClick={(e) => {
            const found = findNearestTarget(e.clientX, e.clientY);
            if (!found) return;
            const nextId =
              selectedCellId === found.cell.cellId ? null : found.cell.cellId;
            onSelectCell(nextId);
          }}
        />

        {/* Non-blocking Error Retry Overlay */}
        {errorMessage ? (
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-xl border border-[#F43F5E]/40 bg-[#0F1E3D]/95 px-3 py-2 text-xs text-[#FECDD3] shadow-lg">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{errorMessage}</span>
            </span>
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="shrink-0 rounded-full bg-[#F97316] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#EA580C]"
              >
                {displayLang === "hi" ? "पुनः प्रयास" : "Retry"}
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Hover Tooltip */}
        {hoveredTarget ? (
          <div
            role="tooltip"
            style={{
              left: `${Math.min(Math.max(hoveredTarget.x, 86), size.width - 86)}px`,
              top: `${hoveredTarget.y > 120 ? hoveredTarget.y - 12 : hoveredTarget.y + 18}px`,
              transform:
                hoveredTarget.y > 120
                  ? "translate(-50%, -100%)"
                  : "translate(-50%, 0%)",
            }}
            className="pointer-events-none absolute z-20 w-44 rounded-xl border border-white/15 bg-[#0F1E3D]/95 p-2.5 text-left text-xs shadow-xl backdrop-blur-sm"
          >
            <p className="font-bold leading-snug text-white">
              {displayLang === "hi"
                ? hoveredTarget.cell.primaryDistrictHi
                : hoveredTarget.cell.primaryDistrict}
            </p>
            <p className="text-[11px] text-[#FDBA74]">
              {hoveredTarget.cell.primaryState}
              {hoveredTarget.cell.isIsland ? " · Island" : ""}
            </p>
            <div className="mt-1.5 space-y-0.5 border-t border-white/10 pt-1.5 text-[11px] text-[#E3ECF7]">
              <div className="flex justify-between">
                <span>{displayLang === "hi" ? "अस्पताल" : "Hospitals"}</span>
                <span className="font-bold text-[#5EEAD4]">
                  {hoveredTarget.cell.facilityCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span>{displayLang === "hi" ? "रक्त केंद्र" : "Blood banks"}</span>
                <span className="font-bold text-[#FDA4AF]">
                  {hoveredTarget.cell.bloodBankCount}
                </span>
              </div>
              {hoveredTarget.cell.matchingBloodUnits !== null ? (
                <div className="flex justify-between">
                  <span>{displayLang === "hi" ? "रक्त यूनिट" : "Blood units"}</span>
                  <span className="font-bold text-[#FDA4AF]">
                    {hoveredTarget.cell.matchingBloodUnits}
                  </span>
                </div>
              ) : null}
            </div>
            <p className="mt-1.5 text-[10px] font-medium text-[#94A3B8]">
              {displayLang === "hi"
                ? "फ़िल्टर करने के लिए क्लिक करें"
                : "Click dot to filter list"}
            </p>
          </div>
        ) : null}
      </div>

      {/* Footer Legend & Live Grid Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0F1E3D]/55 px-5 py-3 text-[11px] sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#E3ECF7]">
          {mode === "blood" ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-full bg-[#F43F5E]"
                aria-hidden="true"
              />
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {pickText(SITE_COPY.legendBlood, displayLang)}
              </span>
            </span>
          ) : null}
          <span
            className={cn(
              "font-semibold",
              displayLang === "hi" ? "font-devanagari" : "",
            )}
          >
            {pickText(SITE_COPY.legendFacilities, displayLang)}
          </span>
          {DENSITY_STEPS.map((step) => (
            <span key={step.label} className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: step.color }}
                aria-hidden="true"
              />
              {step.label}
            </span>
          ))}
        </div>

        {selectedCellObj ? (
          <span className="font-semibold text-[#FDBA74]">
            {displayLang === "hi"
              ? selectedCellObj.primaryDistrictHi
              : selectedCellObj.primaryDistrict}
          </span>
        ) : hospitalCount > 0 ? (
          <span
            className={cn(
              "text-[11px] text-[#CBD5E1]",
              displayLang === "hi" ? "font-devanagari" : "",
            )}
          >
            {displayLang === "hi"
              ? `${hospitalCount.toLocaleString("en-IN")} अस्पताल · ${areaCount.toLocaleString("en-IN")} क्षेत्र`
              : `${hospitalCount.toLocaleString("en-IN")} hospitals in ${areaCount.toLocaleString("en-IN")} areas`}
          </span>
        ) : null}
      </div>
    </aside>
  );
}
