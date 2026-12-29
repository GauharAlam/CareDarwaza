"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, PhoneCall, X } from "lucide-react";
import { BrandHeader } from "@/components/BrandHeader";
import { DirectoryResults } from "@/components/DirectoryResults";
import { FacilityDetailDrawer } from "@/components/FacilityDetailDrawer";
import { FeatureStrip } from "@/components/FeatureStrip";
import { HeroSearchCard } from "@/components/HeroSearchCard";
import { IndiaDotMapCard } from "@/components/IndiaDotMapCard";
import {
  ApiClientError,
  toApiLang,
  useBloodQuery,
  useBloodTickerQuery,
  useDoctorsQuery,
  useFacilitiesQuery,
  useLocationsQuery,
  useMapGridQuery,
  useStatsSummaryQuery,
} from "@/hooks/useCareDarwazaApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { isWithinIndiaBounds } from "@/lib/geo/grid";
import { MAP_REGION_PRESETS, SITE_COPY } from "@/lib/i18n/dictionary";
import { pickText, type DisplayLang } from "@/lib/i18n/types";
import type {
  ApiMeta,
  BloodComponentEnum,
  BloodGroupEnum,
  DiscoveryMode,
  FacilityFilterChip,
} from "@/lib/validators";

const RESULTS_PAGE_LIMIT = 24;

function parseInitialMode(raw: string | null): DiscoveryMode {
  if (raw === "blood" || raw === "doctor") return raw;
  return "nearby";
}

function parseInitialLang(raw: string | null): DisplayLang {
  if (raw === "en" || raw === "hi") return raw;
  return "both";
}

function parseInitialFilters(raw: string | null): FacilityFilterChip[] {
  if (!raw) return [];
  const valid: ReadonlySet<string> = new Set([
    "emergency",
    "icu",
    "blood",
    "delivery",
    "sick_child",
    "dialysis",
  ]);
  return raw
    .split(",")
    .map((v) => v.trim())
    .filter((v): v is FacilityFilterChip => valid.has(v));
}

function parseInitialBloodGroup(raw: string | null): BloodGroupEnum | null {
  if (!raw) return null;
  const valid: ReadonlySet<string> = new Set([
    "A_POS",
    "A_NEG",
    "B_POS",
    "B_NEG",
    "AB_POS",
    "AB_NEG",
    "O_POS",
    "O_NEG",
  ]);
  return valid.has(raw) ? (raw as BloodGroupEnum) : null;
}

function parseInitialComponent(raw: string | null): BloodComponentEnum | null {
  if (!raw) return null;
  const valid: ReadonlySet<string> = new Set([
    "WHOLE_BLOOD",
    "PRBC",
    "PLATELETS",
    "PLASMA",
  ]);
  return valid.has(raw) ? (raw as BloodComponentEnum) : null;
}

function extractErrorMessages(error: unknown): {
  message: string | null;
  messageHi: string | null;
} {
  if (!error) return { message: null, messageHi: null };
  if (error instanceof ApiClientError) {
    return { message: error.message, messageHi: error.messageHi };
  }
  if (error instanceof Error) {
    return { message: error.message, messageHi: null };
  }
  return {
    message: "Unexpected error while loading data.",
    messageHi: "डेटा लोड करते समय अप्रत्याशित त्रुटि हुई।",
  };
}

export function CareDarwazaApp() {
  const searchParams = useSearchParams();

  const [displayLang, setDisplayLang] = React.useState<DisplayLang>(() =>
    parseInitialLang(searchParams.get("lang")),
  );
  const [mode, setMode] = React.useState<DiscoveryMode>(() =>
    parseInitialMode(searchParams.get("mode")),
  );
  const [searchQuery, setSearchQuery] = React.useState<string>(
    () => searchParams.get("q") ?? "",
  );
  const debouncedQuery = useDebouncedValue(searchQuery, 250);

  const [selectedState, setSelectedState] = React.useState<string | null>(
    () => searchParams.get("state"),
  );
  const [selectedDistrict, setSelectedDistrict] = React.useState<string | null>(
    () => searchParams.get("district"),
  );
  const [selectedCellId, setSelectedCellId] = React.useState<string | null>(
    () => searchParams.get("cell"),
  );
  const [selectedFilters, setSelectedFilters] = React.useState<
    FacilityFilterChip[]
  >(() => parseInitialFilters(searchParams.get("filters")));
  const [selectedBloodGroup, setSelectedBloodGroup] =
    React.useState<BloodGroupEnum | null>(() =>
      parseInitialBloodGroup(searchParams.get("group")),
    );
  const [selectedComponent, setSelectedComponent] =
    React.useState<BloodComponentEnum | null>(() =>
      parseInitialComponent(searchParams.get("component")),
    );
  const [selectedSpecialty, setSelectedSpecialty] = React.useState<string | null>(
    () => searchParams.get("specialty"),
  );
  const [activeRegionId, setActiveRegionId] = React.useState<string>("all");
  const [page, setPage] = React.useState<number>(1);
  const [userCoords, setUserCoords] = React.useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [isLocating, setIsLocating] = React.useState(false);
  const [locationNotice, setLocationNotice] = React.useState<string | null>(null);
  const [geoToast, setGeoToast] = React.useState<string | null>(null);
  const [activeFacilityIdOrSlug, setActiveFacilityIdOrSlug] = React.useState<
    string | null
  >(null);

  // Auto-dismiss geolocation toast after 6 seconds
  React.useEffect(() => {
    if (!geoToast) return;
    const timer = window.setTimeout(() => setGeoToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [geoToast]);

  const apiLang = toApiLang(displayLang);

  // Sync <html lang> cleanly
  React.useEffect(() => {
    document.documentElement.lang = displayLang === "hi" ? "hi" : "en";
  }, [displayLang]);

  // Keep mode, query, state, district, cell, filters, blood/doctor selections, and lang synced to URL
  React.useEffect(() => {
    const params = new URLSearchParams();
    if (displayLang !== "both") params.set("lang", displayLang);
    if (mode !== "nearby") params.set("mode", mode);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    if (selectedState) params.set("state", selectedState);
    if (selectedDistrict) params.set("district", selectedDistrict);
    if (selectedCellId) params.set("cell", selectedCellId);
    if (selectedFilters.length > 0) {
      params.set("filters", selectedFilters.join(","));
    }
    if (selectedBloodGroup) params.set("group", selectedBloodGroup);
    if (selectedComponent) params.set("component", selectedComponent);
    if (selectedSpecialty) params.set("specialty", selectedSpecialty);

    const qs = params.toString();
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [
    displayLang,
    mode,
    searchQuery,
    selectedState,
    selectedDistrict,
    selectedCellId,
    selectedFilters,
    selectedBloodGroup,
    selectedComponent,
    selectedSpecialty,
  ]);

  // Reset pagination whenever discovery criteria change
  React.useEffect(() => {
    setPage(1);
  }, [
    mode,
    debouncedQuery,
    selectedState,
    selectedDistrict,
    selectedCellId,
    selectedFilters,
    selectedBloodGroup,
    selectedComponent,
    selectedSpecialty,
    userCoords,
  ]);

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

  // Live API queries via TanStack Query
  const statsQuery = useStatsSummaryQuery(apiLang);
  const statesQuery = useLocationsQuery(null, apiLang);

  // Blood and doctor search stay "Coming soon" until the server reports a data
  // source for them, then switch on without a code change.
  const availability = statsQuery.data?.data ?? null;
  const comingSoonModes = React.useMemo<DiscoveryMode[]>(() => {
    if (!availability) return [];
    const modes: DiscoveryMode[] = [];
    if (!availability.bloodSearchAvailable) modes.push("blood");
    if (!availability.doctorSearchAvailable) modes.push("doctor");
    return modes;
  }, [availability]);
  const isComingSoon = comingSoonModes.includes(mode);
  const bloodTickerQuery = useBloodTickerQuery(apiLang, {
    enabled: availability?.bloodSearchAvailable ?? false,
  });

  const mapGridQuery = useMapGridQuery({
    minLat: regionBounds.minLat,
    maxLat: regionBounds.maxLat,
    minLng: regionBounds.minLng,
    maxLng: regionBounds.maxLng,
    mode: isComingSoon ? "nearby" : mode,
    filters: mode === "nearby" ? selectedFilters : [],
    group: mode === "blood" ? selectedBloodGroup : null,
    component: mode === "blood" ? selectedComponent : null,
    state: selectedState,
    district: selectedDistrict,
    inStockOnly: false,
    lang: apiLang,
  });

  const facilitiesQuery = useFacilitiesQuery(
    {
      q: debouncedQuery,
      state: selectedState,
      district: selectedDistrict,
      cellId: selectedCellId,
      filters: selectedFilters,
      lat: userCoords?.lat ?? null,
      lng: userCoords?.lng ?? null,
      page,
      limit: RESULTS_PAGE_LIMIT,
      lang: apiLang,
    },
    { enabled: mode === "nearby" },
  );

  const bloodQuery = useBloodQuery(
    {
      q: debouncedQuery,
      group: selectedBloodGroup,
      component: selectedComponent,
      state: selectedState,
      district: selectedDistrict,
      cellId: selectedCellId,
      lat: userCoords?.lat ?? null,
      lng: userCoords?.lng ?? null,
      inStockOnly: false,
      page,
      limit: RESULTS_PAGE_LIMIT,
      lang: apiLang,
    },
    { enabled: mode === "blood" && !isComingSoon },
  );

  const doctorsQuery = useDoctorsQuery(
    {
      q: debouncedQuery,
      specialty: selectedSpecialty,
      state: selectedState,
      district: selectedDistrict,
      verifiedOnly: false,
      page,
      limit: RESULTS_PAGE_LIMIT,
      lang: apiLang,
    },
    { enabled: mode === "doctor" && !isComingSoon },
  );

  const statesList = React.useMemo(
    () => statesQuery.data?.data.states ?? [],
    [statesQuery.data],
  );
  const mapCells = React.useMemo(
    () => mapGridQuery.data?.data.cells ?? [],
    [mapGridQuery.data],
  );
  const mapTotalCells = mapGridQuery.data?.data.totalCells ?? mapCells.length;

  const selectedCellLabel = React.useMemo(() => {
    if (!selectedCellId) return null;
    const found = mapCells.find((c) => c.cellId === selectedCellId);
    if (!found) return selectedCellId;
    return displayLang === "hi"
      ? `${found.primaryDistrictHi}, ${found.primaryState}`
      : `${found.primaryDistrict}, ${found.primaryState}`;
  }, [selectedCellId, mapCells, displayLang]);

  const statsData = statsQuery.data?.data ?? null;
  const totalCountForMode: number | null = statsData
    ? mode === "nearby"
      ? statsData.totalFacilities
      : mode === "blood"
        ? statsData.bloodCentreCount
        : statsData.verifiedDoctorsCount
    : null;

  const activeListMeta: ApiMeta | null =
    mode === "nearby"
      ? (facilitiesQuery.data?.meta ?? null)
      : mode === "blood"
        ? (bloodQuery.data?.meta ?? null)
        : (doctorsQuery.data?.meta ?? null);

  const activeHeroMeta: ApiMeta | null =
    activeListMeta ?? statsQuery.data?.meta ?? mapGridQuery.data?.meta ?? null;

  const isResultsLoading =
    mode === "nearby"
      ? facilitiesQuery.isLoading
      : mode === "blood"
        ? bloodQuery.isLoading
        : doctorsQuery.isLoading;

  const isResultsFetching =
    mode === "nearby"
      ? facilitiesQuery.isFetching
      : mode === "blood"
        ? bloodQuery.isFetching
        : doctorsQuery.isFetching;

  const activeResultsError =
    mode === "nearby"
      ? facilitiesQuery.error
      : mode === "blood"
        ? bloodQuery.error
        : doctorsQuery.error;
  const { message: resultsErrorMessage, messageHi: resultsErrorMessageHi } =
    extractErrorMessages(activeResultsError);
  const { message: mapErrorMessage } = extractErrorMessages(mapGridQuery.error);

  const handleRetryResults = () => {
    if (mode === "nearby") void facilitiesQuery.refetch();
    else if (mode === "blood") void bloodQuery.refetch();
    else void doctorsQuery.refetch();
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      selectedState ||
      selectedDistrict ||
      selectedCellId ||
      selectedFilters.length > 0 ||
      selectedBloodGroup ||
      selectedComponent ||
      selectedSpecialty ||
      userCoords,
  );

  const handleToggleFilter = (chip: FacilityFilterChip) => {
    setSelectedFilters((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip],
    );
  };

  const handleLocationChange = (
    stateCode: string | null,
    district: string | null,
  ) => {
    setSelectedState(stateCode);
    setSelectedDistrict(district);
    setSelectedCellId(null);
    if (stateCode === "LD") {
      setActiveRegionId("ld");
    } else if (stateCode === "AN") {
      setActiveRegionId("an");
    } else if (!stateCode) {
      setActiveRegionId("all");
    } else {
      const state = statesList.find((s) => s.code === stateCode);
      if (state) {
        const lat = (state.bbox.minLat + state.bbox.maxLat) / 2;
        const lng = (state.bbox.minLng + state.bbox.maxLng) / 2;
        if (lng > 85) setActiveRegionId("east");
        else if (lat > 24.5) setActiveRegionId("north");
        else if (lng < 76.5 && lat > 15) setActiveRegionId("west");
        else setActiveRegionId("south");
      }
    }
  };

  const handleUseMyLocation = () => {
    setLocationNotice(null);
    setGeoToast(null);
    if (!navigator.geolocation) {
      const msg = pickText(SITE_COPY.locationDenied, displayLang);
      setLocationNotice(msg);
      setGeoToast(msg);
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;
        if (!isWithinIndiaBounds(latitude, longitude)) {
          const msg = pickText(SITE_COPY.locationOutsideIndia, displayLang);
          setLocationNotice(msg);
          setGeoToast(msg);
          return;
        }
        setUserCoords({ lat: latitude, lng: longitude });
      },
      () => {
        setIsLocating(false);
        const msg = pickText(SITE_COPY.locationDenied, displayLang);
        setLocationNotice(msg);
        setGeoToast(msg);
      },
      { timeout: 8000, maximumAge: 60_000 },
    );
  };

  const handleClearAllFilters = () => {
    setSearchQuery("");
    setSelectedState(null);
    setSelectedDistrict(null);
    setSelectedCellId(null);
    setSelectedFilters([]);
    setSelectedBloodGroup(null);
    setSelectedComponent(null);
    setSelectedSpecialty(null);
    setUserCoords(null);
    setLocationNotice(null);
    setActiveRegionId("all");
    setPage(1);
  };

  const handleTickerClick = (group: BloodGroupEnum) => {
    setMode("blood");
    setSelectedBloodGroup(group);
    const el = document.getElementById("results");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSearchSubmit = () => {
    const el = document.getElementById("results");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    const el = document.getElementById("results");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const footerSourceLine =
    activeHeroMeta?.source === "demo"
      ? "CareDarwaza · Indigo Meridian & Warm Coral UI · Demo dataset"
      : activeHeroMeta?.degraded
        ? "CareDarwaza · Indigo Meridian & Warm Coral UI · Fallback source active"
        : "CareDarwaza · Indigo Meridian & Warm Coral UI · Live API";

  return (
    <div id="top" className="relative min-h-screen overflow-x-hidden bg-[#F7F8FA]">
      {/* Soft #E3ECF7 Organic Wave Blobs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[560px] overflow-hidden"
      >
        <div className="absolute -top-32 -left-24 h-96 w-[55vw] rounded-full bg-[#E3ECF7]/85 blur-3xl" />
        <div className="absolute top-12 -right-28 h-[420px] w-[52vw] rounded-full bg-[#E3ECF7] blur-3xl" />
      </div>

      <BrandHeader
        displayLang={displayLang}
        onDisplayLangChange={setDisplayLang}
      />

      <main className="relative z-10 space-y-10 pb-16 sm:space-y-12">
        {/* Asymmetric Editorial Hero Grid */}
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-stretch gap-5 px-4 sm:px-6 lg:grid-cols-12 lg:gap-6 lg:px-8">
          <div className="flex min-w-0 flex-col lg:col-span-7">
            <HeroSearchCard
              displayLang={displayLang}
              mode={mode}
              onModeChange={setMode}
              comingSoonModes={comingSoonModes}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onSearchSubmit={handleSearchSubmit}
              totalCountForMode={totalCountForMode}
              isStatsLoading={statsQuery.isLoading}
              sourceMeta={activeHeroMeta}
              states={statesList}
              isStatesLoading={statesQuery.isLoading}
              tickerItems={bloodTickerQuery.data?.data.items ?? []}
              isTickerLoading={bloodTickerQuery.isLoading}
              selectedFilters={selectedFilters}
              onToggleFilter={handleToggleFilter}
              selectedBloodGroup={selectedBloodGroup}
              onSelectBloodGroup={setSelectedBloodGroup}
              selectedComponent={selectedComponent}
              onSelectComponent={setSelectedComponent}
              selectedSpecialty={selectedSpecialty}
              onSelectSpecialty={setSelectedSpecialty}
              selectedState={selectedState}
              selectedDistrict={selectedDistrict}
              onLocationChange={handleLocationChange}
              isLocating={isLocating}
              hasUserCoords={Boolean(userCoords)}
              locationNotice={locationNotice}
              onUseMyLocation={handleUseMyLocation}
              onClearLocation={() => setUserCoords(null)}
              onTickerClick={handleTickerClick}
            />
          </div>

          <div className="flex min-w-0 flex-col lg:col-span-5">
            <IndiaDotMapCard
              displayLang={displayLang}
              mode={isComingSoon ? "nearby" : mode}
              cells={mapCells}
              totalCells={mapTotalCells}
              isLoading={mapGridQuery.isLoading}
              isFetching={mapGridQuery.isFetching}
              errorMessage={mapErrorMessage}
              onRetry={() => void mapGridQuery.refetch()}
              meta={mapGridQuery.data?.meta ?? null}
              selectedCellId={selectedCellId}
              onSelectCell={(cellId) => {
                // Map dots are hospitals here, so show the hospital results.
                if (isComingSoon) setMode("nearby");
                setSelectedCellId(cellId);
              }}
              activeRegionId={activeRegionId}
              onRegionChange={setActiveRegionId}
            />
          </div>
        </div>

        <FeatureStrip
          displayLang={displayLang}
          comingSoonModes={comingSoonModes}
        />

        {isComingSoon ? null : (
          <DirectoryResults
            displayLang={displayLang}
            mode={mode}
            isLoading={isResultsLoading}
            isFetching={isResultsFetching}
            errorMessage={resultsErrorMessage}
            errorMessageHi={resultsErrorMessageHi}
            onRetry={handleRetryResults}
            meta={activeListMeta}
            pagination={activeListMeta?.pagination ?? null}
            onPageChange={handlePageChange}
            facilities={facilitiesQuery.data?.data.items ?? []}
            bloodStocks={bloodQuery.data?.data.items ?? []}
            bloodSummary={bloodQuery.data?.data.summary ?? null}
            doctors={doctorsQuery.data?.data.items ?? []}
            selectedCellLabel={selectedCellLabel}
            hasActiveFilters={hasActiveFilters}
            onClearCell={() => setSelectedCellId(null)}
            onClearAllFilters={handleClearAllFilters}
            onOpenFacility={setActiveFacilityIdOrSlug}
          />
        )}
      </main>

      {/* Emergency Helplines Footer */}
      <footer className="border-t border-[#E3ECF7] bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="space-y-1">
            <p className="font-serif text-base font-semibold text-[#0F1E3D]">
              {pickText(SITE_COPY.helplineTitle, displayLang)}
            </p>
            <p className="text-xs leading-relaxed text-slate-600">
              {footerSourceLine}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { code: "108", label: "Ambulance" },
              { code: "112", label: "Emergency" },
              { code: "104", label: "Health & Blood" },
            ].map((hl) => (
              <a
                key={hl.code}
                href={`tel:${hl.code}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#F43F5E]/25 bg-[#F43F5E]/10 px-3 py-1.5 text-xs font-bold text-[#BE123C] transition-colors hover:bg-[#F43F5E]/20"
              >
                <PhoneCall className="size-3.5" aria-hidden="true" />
                <span>
                  {hl.code} · {hl.label}
                </span>
              </a>
            ))}
          </div>
        </div>
      </footer>

      <FacilityDetailDrawer
        facilityIdOrSlug={activeFacilityIdOrSlug}
        open={Boolean(activeFacilityIdOrSlug)}
        onOpenChange={(open) => {
          if (!open) setActiveFacilityIdOrSlug(null);
        }}
        onSelectFacility={setActiveFacilityIdOrSlug}
        displayLang={displayLang}
      />

      {geoToast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start gap-2.5 rounded-2xl border border-[#FDBA74]/40 bg-[#0F1E3D] px-4 py-3 text-xs font-medium leading-relaxed text-white shadow-2xl"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#FDBA74]" aria-hidden="true" />
          <span className="min-w-0 flex-1">{geoToast}</span>
          <button
            type="button"
            onClick={() => setGeoToast(null)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded-full p-1 text-[#CBD5E1] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
