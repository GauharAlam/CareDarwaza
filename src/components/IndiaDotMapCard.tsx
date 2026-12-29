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
  totalCells?: number;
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

interface ProjectedTarget {
  cell: MapGridCellDto;
  x: number;
  y: number;
  populated: boolean;
  hasBlood: boolean;
  radius: number;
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
  totalCells,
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

  const fallbackSilhouette = React.useMemo(() => getIndiaSilhouetteDots(), []);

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

  // Pre-compute projected coordinates for ALL live grid cells within viewport
  const { visibleTargets, populatedTargets, unpopulatedTargets, populatedCount } =
    React.useMemo(() => {
      const padding = activeRegionId === "all" ? 18 : 26;
      const visible: ProjectedTarget[] = [];
      const populatedList: ProjectedTarget[] = [];
      const unpopulatedList: ProjectedTarget[] = [];
      let popTotal = 0;

      for (const cell of cells) {
        const bloodUnits = cell.matchingBloodUnits ?? 0;
        const hasBlood = cell.bloodBankCount > 0 || bloodUnits > 0;
        const populated = cell.facilityCount > 0 || hasBlood;
        if (populated) popTotal += 1;

        const p = projectCoord(
          cell.centerLat,
          cell.centerLng,
          regionBounds,
          size.width,
          size.height,
          padding,
        );
        if (
          p.x < -14 ||
          p.x > size.width + 14 ||
          p.y < -14 ||
          p.y > size.height + 14
        ) {
          continue;
        }

        const baseRadius =
          activeRegionId === "all"
            ? size.width < 360
              ? 1.25
              : 1.48
            : 2.0;
        const radius = populated
          ? Math.min(
              7.2,
              (activeRegionId === "all" ? 2.85 : 3.4) +
                Math.log10(Math.max(cell.facilityCount, bloodUnits > 0 ? 1 : 0) + 1) *
                  3.5,
            )
          : cell.isIsland
            ? baseRadius * 1.25
            : baseRadius;

        const target: ProjectedTarget = {
          cell,
          x: p.x,
          y: p.y,
          populated,
          hasBlood,
          radius,
        };
        visible.push(target);
        if (populated) {
          populatedList.push(target);
        } else {
          unpopulatedList.push(target);
        }
      }

      return {
        visibleTargets: visible,
        populatedTargets: populatedList,
        unpopulatedTargets: unpopulatedList,
        populatedCount: popTotal,
      };
    }, [cells, regionBounds, size.width, size.height, activeRegionId]);

  // HiDPI 2.0x+ DPR-scaled batched canvas draw (+ pulse ring when a cell is selected)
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

    let rafId = 0;

    const drawFrame = (timestamp: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);

      // Subtle atmospheric radial gradient behind India dot-matrix
      const bgGrad = ctx.createRadialGradient(
        size.width * 0.5,
        size.height * 0.48,
        12,
        size.width * 0.5,
        size.height * 0.48,
        Math.max(size.width, size.height) * 0.62,
      );
      bgGrad.addColorStop(0, "rgba(30, 53, 97, 0.55)");
      bgGrad.addColorStop(1, "rgba(22, 41, 77, 0)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, size.width, size.height);

      const padding = activeRegionId === "all" ? 18 : 26;

      // Subtle coordinate graticule lines for editorial precision
      ctx.strokeStyle = "rgba(227, 236, 247, 0.055)";
      ctx.lineWidth = 1;
      for (const latLine of [10, 15, 20, 25, 30, 35]) {
        if (latLine < regionBounds.minLat || latLine > regionBounds.maxLat) continue;
        const p1 = projectCoord(
          latLine,
          regionBounds.minLng,
          regionBounds,
          size.width,
          size.height,
          padding,
        );
        const p2 = projectCoord(
          latLine,
          regionBounds.maxLng,
          regionBounds,
          size.width,
          size.height,
          padding,
        );
        ctx.beginPath();
        ctx.moveTo(0, p1.y);
        ctx.lineTo(size.width, p2.y);
        ctx.stroke();
      }

      if (visibleTargets.length === 0) {
        // Initial placeholder matrix before live /api/map/grid finishes loading
        const baseDotR = activeRegionId === "all" ? 1.55 : 2.15;
        ctx.beginPath();
        for (const dot of fallbackSilhouette) {
          if (dot.isIsland) continue;
          const p = projectCoord(
            dot.lat,
            dot.lng,
            regionBounds,
            size.width,
            size.height,
            padding,
          );
          if (p.x < -8 || p.x > size.width + 8 || p.y < -8 || p.y > size.height + 8) {
            continue;
          }
          ctx.moveTo(p.x + baseDotR, p.y);
          ctx.arc(p.x, p.y, baseDotR, 0, Math.PI * 2);
        }
        ctx.fillStyle = "rgba(148, 179, 214, 0.22)";
        ctx.fill();

        ctx.beginPath();
        const islR = baseDotR * 1.2;
        for (const dot of fallbackSilhouette) {
          if (!dot.isIsland) continue;
          const p = projectCoord(
            dot.lat,
            dot.lng,
            regionBounds,
            size.width,
            size.height,
            padding,
          );
          if (p.x < -8 || p.x > size.width + 8 || p.y < -8 || p.y > size.height + 8) {
            continue;
          }
          ctx.moveTo(p.x + islR, p.y);
          ctx.arc(p.x, p.y, islR, 0, Math.PI * 2);
        }
        ctx.fillStyle = "rgba(20, 184, 166, 0.34)";
        ctx.fill();
      } else {
        // Layer 1: Batched unpopulated mainland 25 km grid cells (subtle cool dot)
        ctx.beginPath();
        for (const t of unpopulatedTargets) {
          if (t.cell.isIsland) continue;
          ctx.moveTo(t.x + t.radius, t.y);
          ctx.arc(t.x, t.y, t.radius, 0, Math.PI * 2);
        }
        ctx.fillStyle = "rgba(148, 179, 214, 0.26)";
        ctx.fill();

        // Layer 2: Batched unpopulated island cells (Lakshadweep & A&N)
        ctx.beginPath();
        for (const t of unpopulatedTargets) {
          if (!t.cell.isIsland) continue;
          ctx.moveTo(t.x + t.radius, t.y);
          ctx.arc(t.x, t.y, t.radius, 0, Math.PI * 2);
        }
        ctx.fillStyle = "rgba(20, 184, 166, 0.42)";
        ctx.fill();
      }

      // Subtle labels for Lakshadweep & A&N in All-India view
      if (activeRegionId === "all") {
        ctx.font = '600 9px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillStyle = "rgba(227, 236, 247, 0.62)";
        const ldPos = projectCoord(
          9.6,
          70.6,
          regionBounds,
          size.width,
          size.height,
          padding,
        );
        ctx.textAlign = "right";
        ctx.fillText("LD", Math.max(ldPos.x + 12, 18), ldPos.y + 4);
        const anPos = projectCoord(
          10.0,
          94.3,
          regionBounds,
          size.width,
          size.height,
          padding,
        );
        ctx.textAlign = "left";
        ctx.fillText("A&N", Math.min(anPos.x - 4, size.width - 28), anPos.y + 4);
      }

      // Layer 3: Populated hubs (verified hubs #14B8A6, blood centres #F43F5E)
      const pulsePhase = prefersReducedMotion ? 0.5 : (timestamp / 1400) % 1;

      for (const t of populatedTargets) {
        const isSelected = t.cell.cellId === selectedCellId;
        const isHovered = hoveredTarget?.cell.cellId === t.cell.cellId;
        const r = t.radius + (isHovered ? 1.15 : 0);

        // Soft outer halo
        ctx.beginPath();
        ctx.arc(t.x, t.y, r + 3.0, 0, Math.PI * 2);
        ctx.fillStyle =
          t.hasBlood && mode === "blood"
            ? "rgba(244, 63, 94, 0.28)"
            : t.hasBlood
              ? "rgba(244, 63, 94, 0.16)"
              : "rgba(20, 184, 166, 0.2)";
        ctx.fill();

        // Core dot
        ctx.beginPath();
        ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
        if (t.hasBlood && mode === "blood") {
          ctx.fillStyle = "#F43F5E";
          ctx.fill();
        } else {
          ctx.fillStyle = t.cell.verifiedCount > 0 ? "#14B8A6" : "#5EEAD4";
          ctx.fill();
          if (t.hasBlood) {
            ctx.beginPath();
            ctx.arc(t.x, t.y, Math.max(1.9, r * 0.46), 0, Math.PI * 2);
            ctx.fillStyle = "#F43F5E";
            ctx.fill();
          }
        }

        if (isHovered || isSelected) {
          ctx.beginPath();
          ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }

      // Layer 4: Highlight selected/hovered cell (including unpopulated cells)
      const activeSpecialId = selectedCellId ?? hoveredTarget?.cell.cellId ?? null;
      if (activeSpecialId) {
        const special = visibleTargets.find(
          (t) => t.cell.cellId === activeSpecialId,
        );
        if (special) {
          const isSelected = special.cell.cellId === selectedCellId;
          if (isSelected) {
            const ringR = special.radius + 4 + pulsePhase * 11;
            const alpha = (1 - pulsePhase) * 0.88;
            ctx.beginPath();
            ctx.arc(special.x, special.y, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(249, 115, 22, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(special.x, special.y, special.radius + 2.5, 0, Math.PI * 2);
            ctx.strokeStyle = "#F97316";
            ctx.lineWidth = 2;
            ctx.stroke();
          } else if (!special.populated) {
            ctx.beginPath();
            ctx.arc(special.x, special.y, special.radius + 2.2, 0, Math.PI * 2);
            ctx.strokeStyle = "#FFFFFF";
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }
        }
      }

      if (selectedCellId && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    size,
    regionBounds,
    fallbackSilhouette,
    visibleTargets,
    populatedTargets,
    unpopulatedTargets,
    selectedCellId,
    hoveredTarget,
    mode,
    activeRegionId,
  ]);

  const findNearestTarget = React.useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const mx = clientX - rect.left;
      const my = clientY - rect.top;

      // Pass 1: Prioritize populated hubs so hovering near a hub feels effortless
      let bestPop: { target: ProjectedTarget; dist: number } | null = null;
      for (const target of populatedTargets) {
        const dist = Math.hypot(target.x - mx, target.y - my);
        if (dist <= 16 && (!bestPop || dist < bestPop.dist)) {
          bestPop = { target, dist };
        }
      }
      if (bestPop) {
        return {
          cell: bestPop.target.cell,
          x: bestPop.target.x,
          y: bestPop.target.y,
        };
      }

      // Pass 2: Fall back to unpopulated grid cells within tighter 8px hit radius
      let bestEmpty: { target: ProjectedTarget; dist: number } | null = null;
      for (const target of unpopulatedTargets) {
        const dist = Math.hypot(target.x - mx, target.y - my);
        if (dist <= 8 && (!bestEmpty || dist < bestEmpty.dist)) {
          bestEmpty = { target, dist };
        }
      }
      if (bestEmpty) {
        return {
          cell: bestEmpty.target.cell,
          x: bestEmpty.target.x,
          y: bestEmpty.target.y,
        };
      }

      return null;
    },
    [populatedTargets, unpopulatedTargets],
  );

  const displayedTotalCells = totalCells ?? cells.length;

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
          aria-label="Interactive dot-matrix map of India including Jammu and Kashmir, Ladakh, Northeast states, Lakshadweep, and Andaman and Nicobar Islands showing pre-binned 25 km healthcare cells"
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
                <span>{displayLang === "hi" ? "अस्पताल" : "Facilities"}</span>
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
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[#E3ECF7]">
            <span
              className="size-2.5 rounded-full bg-[#14B8A6]"
              aria-hidden="true"
            />
            <span className={displayLang === "hi" ? "font-devanagari" : ""}>
              {pickText(SITE_COPY.legendFacilities, displayLang)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#E3ECF7]">
            <span
              className="size-2.5 rounded-full bg-[#F43F5E]"
              aria-hidden="true"
            />
            <span className={displayLang === "hi" ? "font-devanagari" : ""}>
              {pickText(SITE_COPY.legendBlood, displayLang)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#E3ECF7]">
            <span
              className="size-2.5 rounded-full border-2 border-[#F97316]"
              aria-hidden="true"
            />
            <span className={displayLang === "hi" ? "font-devanagari" : ""}>
              {pickText(SITE_COPY.legendSelected, displayLang)}
            </span>
          </span>
        </div>

        {selectedCellObj ? (
          <span className="font-semibold text-[#FDBA74]">
            {displayLang === "hi"
              ? selectedCellObj.primaryDistrictHi
              : selectedCellObj.primaryDistrict}
          </span>
        ) : (
          <span
            className={cn(
              "text-[10px] text-[#94A3B8]",
              displayLang === "hi" ? "font-devanagari" : "font-mono",
            )}
          >
            {displayLang === "hi"
              ? `${populatedCount} सक्रिय / ${displayedTotalCells.toLocaleString("en-IN")} सेल`
              : `${populatedCount} hubs / ${displayedTotalCells.toLocaleString("en-IN")} cells`}
          </span>
        )}
      </div>
    </aside>
  );
}
