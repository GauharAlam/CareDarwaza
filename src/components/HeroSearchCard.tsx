"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  Baby,
  Check,
  ChevronDown,
  Crosshair,
  Droplets,
  HeartPulse,
  Hospital,
  Loader2,
  MapPin,
  Search,
  Siren,
  Stethoscope,
  X,
} from "lucide-react";
import { ComingSoonPanel } from "@/components/ComingSoonPanel";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { toApiLang, useLocationsQuery } from "@/hooks/useCareDarwazaApi";
import {
  BLOOD_COMPONENT_OPTIONS,
  BLOOD_GROUP_OPTIONS,
  COMING_SOON_COPY,
  DOCTOR_SPECIALTY_OPTIONS,
  HOSPITAL_FILTER_CHIPS,
  MODE_COPY,
  SITE_COPY,
} from "@/lib/i18n/dictionary";
import { formatDual, pickText, type DisplayLang } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type {
  ApiMeta,
  BloodComponentEnum,
  BloodGroupEnum,
  BloodStockItem,
  DiscoveryMode,
  FacilityFilterChip,
  StateItem,
} from "@/lib/validators";

export interface HeroSearchCardProps {
  displayLang: DisplayLang;
  mode: DiscoveryMode;
  onModeChange: (mode: DiscoveryMode) => void;
  /** Modes with no data source yet: they show a notice instead of a search. */
  comingSoonModes: ReadonlyArray<DiscoveryMode>;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onSearchSubmit: () => void;
  totalCountForMode: number | null;
  isStatsLoading: boolean;
  sourceMeta: ApiMeta | null;
  states: ReadonlyArray<StateItem>;
  isStatesLoading: boolean;
  tickerItems: ReadonlyArray<BloodStockItem>;
  isTickerLoading: boolean;
  selectedFilters: ReadonlyArray<FacilityFilterChip>;
  onToggleFilter: (chip: FacilityFilterChip) => void;
  selectedBloodGroup: BloodGroupEnum | null;
  onSelectBloodGroup: (group: BloodGroupEnum | null) => void;
  selectedComponent: BloodComponentEnum | null;
  onSelectComponent: (component: BloodComponentEnum | null) => void;
  selectedSpecialty: string | null;
  onSelectSpecialty: (specialty: string | null) => void;
  selectedState: string | null;
  selectedDistrict: string | null;
  onLocationChange: (stateCode: string | null, district: string | null) => void;
  isLocating: boolean;
  hasUserCoords: boolean;
  locationNotice: string | null;
  onUseMyLocation: () => void;
  onClearLocation: () => void;
  onTickerClick: (group: BloodGroupEnum) => void;
}

const MODE_ORDER: ReadonlyArray<{
  mode: DiscoveryMode;
  Icon: typeof Hospital;
}> = [
  { mode: "nearby", Icon: Hospital },
  { mode: "blood", Icon: Droplets },
  { mode: "doctor", Icon: Stethoscope },
];

const CHIP_ICONS: Record<FacilityFilterChip, typeof Siren> = {
  emergency: Siren,
  icu: Activity,
  blood: Droplets,
  delivery: HeartPulse,
  sick_child: Baby,
  dialysis: Activity,
};

const COMPONENT_SHORT: Record<
  BloodComponentEnum,
  { en: string; hi: string }
> = {
  WHOLE_BLOOD: { en: "WB", hi: "संपूर्ण रक्त" },
  PRBC: { en: "PRBC", hi: "पीआरबीसी" },
  PLATELETS: { en: "PLT", hi: "प्लेटलेट्स" },
  PLASMA: { en: "FFP", hi: "प्लाज़्मा" },
};

export function HeroSearchCard({
  displayLang,
  mode,
  onModeChange,
  comingSoonModes,
  searchQuery,
  onSearchQueryChange,
  onSearchSubmit,
  totalCountForMode,
  isStatsLoading,
  sourceMeta,
  states,
  isStatesLoading,
  tickerItems,
  isTickerLoading,
  selectedFilters,
  onToggleFilter,
  selectedBloodGroup,
  onSelectBloodGroup,
  selectedComponent,
  onSelectComponent,
  selectedSpecialty,
  onSelectSpecialty,
  selectedState,
  selectedDistrict,
  onLocationChange,
  isLocating,
  hasUserCoords,
  locationNotice,
  onUseMyLocation,
  onClearLocation,
  onTickerClick,
}: HeroSearchCardProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [pickerStep, setPickerStep] = React.useState<"state" | "district">("state");
  const [pendingStateCode, setPendingStateCode] = React.useState<string | null>(
    selectedState,
  );
  const apiLang = toApiLang(displayLang);

  // Dynamically load districts for the selected/pending state from GET /api/locations
  const districtLocationsQuery = useLocationsQuery(pendingStateCode, apiLang, {
    enabled: pickerOpen && Boolean(pendingStateCode),
  });
  const selectedStateDistrictsQuery = useLocationsQuery(selectedState, apiLang, {
    enabled: Boolean(selectedState && selectedDistrict),
  });

  // Sync "/" global keyboard shortcut to focus search pill
  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const modeCopy = MODE_COPY[mode];
  const comingSoonMode =
    mode !== "nearby" && comingSoonModes.includes(mode) ? mode : null;
  const headlineEn = comingSoonMode
    ? COMING_SOON_COPY[comingSoonMode].title.en
    : modeCopy.headlineEn;
  const headlineHi = comingSoonMode
    ? COMING_SOON_COPY[comingSoonMode].title.hi
    : modeCopy.subheadingHi;
  const activeStateObj = React.useMemo(
    () => states.find((s) => s.code === selectedState) ?? null,
    [states, selectedState],
  );
  const pendingStateObj = React.useMemo(
    () => states.find((s) => s.code === pendingStateCode) ?? null,
    [states, pendingStateCode],
  );
  const pendingDistricts = districtLocationsQuery.data?.data.districts ?? [];

  const locationPickerLabel = React.useMemo(() => {
    if (activeStateObj && selectedDistrict) {
      const districtsForSelected =
        selectedStateDistrictsQuery.data?.data.districts ?? [];
      const distObj = districtsForSelected.find(
        (d) => d.nameEn === selectedDistrict || d.nameHi === selectedDistrict,
      );
      const distLabel =
        displayLang === "hi" && distObj ? distObj.nameHi : selectedDistrict;
      const stateLabel =
        displayLang === "hi" ? activeStateObj.nameHi : activeStateObj.nameEn;
      return `${distLabel}, ${stateLabel}`;
    }
    if (activeStateObj) {
      return displayLang === "hi"
        ? activeStateObj.nameHi
        : activeStateObj.nameEn;
    }
    return pickText(SITE_COPY.pickStateDistrict, displayLang);
  }, [
    activeStateObj,
    selectedDistrict,
    selectedStateDistrictsQuery.data,
    displayLang,
  ]);

  const handleOpenPickerChange = (open: boolean) => {
    setPickerOpen(open);
    if (open) {
      setPendingStateCode(selectedState);
      setPickerStep(selectedState ? "district" : "state");
    }
  };

  const isDemoSource = sourceMeta?.source === "demo";
  const isDegraded = sourceMeta?.degraded === true;

  return (
    <section
      aria-label="CareDarwaza search"
      className="relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-3xl bg-[#0F1E3D] text-white shadow-2xl"
    >
      {/* Subtle Indigo Radial Accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-[#1E3561]/70 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-12 -left-16 size-56 rounded-full bg-[#F97316]/10 blur-3xl"
      />

      <div className="relative z-10 flex flex-col gap-5 p-5 sm:p-7 lg:p-8">
        {/* Internal Top Nav with Vertical Divider & 3 Bilingual Mode Tabs (single-row on desktop) */}
        <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:gap-3">
          <div className="flex shrink-0 items-center gap-2">
            <span
              className="inline-flex size-2 rounded-full bg-[#14B8A6]"
              aria-hidden="true"
            />
            <span className="text-[11px] font-bold tracking-[0.14em] text-[#E3ECF7]/90 uppercase">
              {displayLang === "hi" ? "खोज मोड" : "DISCOVER"}
            </span>
          </div>

          <span
            aria-hidden="true"
            className="hidden h-5 w-px shrink-0 bg-white/20 sm:block"
          />

          <nav
            aria-label="Discovery modes"
            className={cn(
              "flex min-w-0 flex-wrap items-center gap-1.5",
              // The "Soon" badges make the row too wide for a single line.
              comingSoonModes.length === 0 && "xl:flex-nowrap",
            )}
          >
            {MODE_ORDER.map(({ mode: tabMode, Icon }) => {
              const copy = MODE_COPY[tabMode];
              const isActive = mode === tabMode;
              return (
                <button
                  key={tabMode}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onModeChange(tabMode)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 overflow-visible rounded-full px-2.5 py-1.5 text-[11px] font-semibold leading-[1.45] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] xl:px-3 xl:text-xs",
                    isActive
                      ? "bg-[#1E3561] text-white ring-1 ring-[#F97316]/70 shadow-sm"
                      : "text-[#CBD5E1] hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-3.5 shrink-0",
                      isActive && tabMode === "blood"
                        ? "text-[#F43F5E]"
                        : isActive
                          ? "text-[#FDBA74]"
                          : "text-[#94A3B8]",
                    )}
                    aria-hidden="true"
                  />
                  <span className="whitespace-nowrap">
                    {displayLang === "en" ? copy.tabEn : null}
                    {displayLang === "hi" ? (
                      <span lang="hi" className="font-devanagari">
                        {copy.tabHi}
                      </span>
                    ) : null}
                    {displayLang === "both" ? (
                      <>
                        {copy.tabEn}{" "}
                        <span
                          lang="hi"
                          className="font-devanagari text-[#FDBA74]/95"
                        >
                          / {copy.tabHi}
                        </span>
                      </>
                    ) : null}
                  </span>
                  {comingSoonModes.includes(tabMode) ? (
                    <span
                      className={cn(
                        "rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-[#FDBA74]",
                        displayLang === "hi" ? "font-devanagari" : "",
                      )}
                    >
                      {pickText(SITE_COPY.comingSoonShort, displayLang)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Dynamic Fraunces Headline + Hindi Subheading + Live Count & Source Status */}
        <div className="space-y-2.5">
          {displayLang === "hi" ? (
            <h1
              lang="hi"
              className="font-devanagari text-2xl font-bold leading-[1.38] tracking-tight text-white sm:text-4xl"
            >
              {headlineHi}
            </h1>
          ) : (
            <h1 className="font-serif text-3xl font-semibold leading-[1.15] tracking-tight text-white sm:text-4xl lg:text-[42px]">
              {headlineEn}
            </h1>
          )}

          {displayLang === "both" ? (
            <p
              lang="hi"
              className="font-devanagari text-base font-medium leading-[1.6] text-[#FDBA74] sm:text-lg"
            >
              {headlineHi}
            </p>
          ) : null}

          {comingSoonMode ? null : (
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium leading-relaxed text-[#CBD5E1] sm:text-sm">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="inline-flex size-2 rounded-full bg-[#14B8A6]"
                    aria-hidden="true"
                  />
                  {isStatsLoading && totalCountForMode === null ? (
                    <Skeleton className="h-4 w-52 bg-white/15" />
                  ) : totalCountForMode !== null ? (
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {displayLang === "hi"
                        ? modeCopy.summaryHi(totalCountForMode)
                        : modeCopy.summaryEn(totalCountForMode)}
                    </span>
                  ) : (
                    <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                      {displayLang === "hi"
                        ? "भारत भर में लाइव निर्देशिका"
                        : "Live nationwide directory"}
                    </span>
                  )}
                </span>

                {isDemoSource ? (
                  <span
                    title={
                      displayLang === "hi"
                        ? "डेटाबेस कॉन्फ़िगर न होने पर डेमो डेटा दिखाया जा रहा है"
                        : "Showing seeded demo dataset while PostgreSQL is unavailable"
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border border-[#FDBA74]/35 bg-[#F97316]/15 px-2.5 py-0.5 text-[11px] font-bold leading-[1.4] text-[#FDBA74]",
                      displayLang === "hi" ? "font-devanagari" : "",
                    )}
                  >
                    {displayLang === "en" ? "Demo" : null}
                    {displayLang === "hi" ? "डेमो" : null}
                    {displayLang === "both" ? "Demo / डेमो" : null}
                  </span>
                ) : null}

                {isDegraded ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold leading-[1.4] text-amber-200",
                      displayLang === "hi" ? "font-devanagari" : "",
                    )}
                  >
                    <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                    <span>
                      {displayLang === "hi"
                        ? "वैकल्पिक स्रोत सक्रिय"
                        : "Fallback active"}
                    </span>
                  </span>
                ) : null}
              </div>
          )}
        </div>

        {comingSoonMode ? (
          <ComingSoonPanel mode={comingSoonMode} displayLang={displayLang} />
        ) : (
          <>
            {/* Pill Search Bar with Warm Coral Search Button & "/" shortcut */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSearchSubmit();
              }}
              className="flex flex-col gap-2 rounded-2xl bg-white p-1.5 shadow-lg sm:flex-row sm:items-center sm:rounded-full sm:p-1.5"
            >
              <div className="relative flex min-w-0 flex-1 items-center gap-2.5 px-3 py-1.5">
                <Search
                  className="size-4 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  placeholder={
                    displayLang === "hi"
                      ? modeCopy.placeholderHi
                      : modeCopy.placeholderEn
                  }
                  aria-label={
                    displayLang === "hi"
                      ? modeCopy.placeholderHi
                      : modeCopy.placeholderEn
                  }
                  className={cn(
                    "w-full min-w-0 bg-transparent text-sm leading-normal text-[#0F1E3D] placeholder:text-slate-400 focus:outline-none sm:text-[15px]",
                    displayLang === "hi" ? "font-devanagari" : "",
                  )}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => onSearchQueryChange("")}
                    aria-label="Clear search query"
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : (
                  <kbd
                    title={pickText(SITE_COPY.searchShortcutHint, displayLang)}
                    className="hidden shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-slate-500 sm:inline-block"
                  >
                    /
                  </kbd>
                )}
              </div>

              <Button
                type="submit"
                className="w-full rounded-xl bg-[#F97316] px-6 py-2.5 text-sm font-bold leading-[1.45] text-white shadow-sm hover:bg-[#EA580C] sm:w-auto sm:rounded-full"
              >
                {displayLang === "hi" ? (
                  <span lang="hi" className="font-devanagari">
                    {SITE_COPY.searchButton.hi}
                  </span>
                ) : (
                  SITE_COPY.searchButton.en
                )}
              </Button>
            </form>

            {/* Geolocation Button + Cascading Live State/District Popover */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={hasUserCoords ? onClearLocation : onUseMyLocation}
                disabled={isLocating}
                className={cn(
                  "inline-flex items-center gap-2 overflow-visible rounded-full px-3.5 py-2 text-xs font-semibold leading-[1.45] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:opacity-60",
                  hasUserCoords
                    ? "bg-[#14B8A6]/20 text-[#5EEAD4] ring-1 ring-[#14B8A6]/50 hover:bg-[#14B8A6]/30"
                    : "bg-[#1E3561] text-[#E3ECF7] hover:bg-[#2A477E]",
                )}
              >
                {isLocating ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Crosshair className="size-3.5" aria-hidden="true" />
                )}
                <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                  {isLocating
                    ? pickText(SITE_COPY.locating, displayLang)
                    : hasUserCoords
                      ? `${pickText(SITE_COPY.locationActive, displayLang)} ×`
                      : pickText(SITE_COPY.useLocation, displayLang)}
                </span>
              </button>

              <Popover open={pickerOpen} onOpenChange={handleOpenPickerChange}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex max-w-full items-center gap-1.5 overflow-visible rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium leading-[1.45] text-[#E3ECF7] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                  >
                    <MapPin
                      className="size-3.5 shrink-0 text-[#FDBA74]"
                      aria-hidden="true"
                    />
                    <span
                      className={cn(
                        "truncate",
                        displayLang === "hi" ? "font-devanagari" : "",
                      )}
                    >
                      {locationPickerLabel}
                    </span>
                    <ChevronDown
                      className="size-3.5 shrink-0 opacity-75"
                      aria-hidden="true"
                    />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-80 max-w-[calc(100vw-2rem)] p-0"
                >
                  <div className="flex items-center justify-between border-b border-[#E3ECF7] px-3 py-2">
                    <span className="text-xs font-bold text-[#0F1E3D]">
                      {pickerStep === "state"
                        ? formatDual("Select State / UT", "राज्य चुनें", displayLang)
                        : pendingStateObj
                          ? formatDual(
                              `${pendingStateObj.nameEn} Districts`,
                              `${pendingStateObj.nameHi} ज़िले`,
                              displayLang,
                            )
                          : "Districts"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {pickerStep === "district" ? (
                        <button
                          type="button"
                          onClick={() => setPickerStep("state")}
                          className="text-xs font-semibold text-[#F97316] hover:underline"
                        >
                          {displayLang === "hi" ? "वापस" : "Back"}
                        </button>
                      ) : null}
                      {selectedState ? (
                        <button
                          type="button"
                          onClick={() => {
                            onLocationChange(null, null);
                            setPendingStateCode(null);
                            setPickerStep("state");
                            setPickerOpen(false);
                          }}
                          className="text-xs font-medium text-slate-500 hover:text-[#0F1E3D]"
                        >
                          {displayLang === "hi" ? "हटाएँ" : "Reset"}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <Command>
                    <CommandInput
                      placeholder={
                        pickerStep === "state"
                          ? displayLang === "hi"
                            ? "राज्य या केंद्र शासित प्रदेश खोजें…"
                            : "Search state or UT (e.g. Lakshadweep)…"
                          : displayLang === "hi"
                            ? "ज़िला खोजें…"
                            : "Search district…"
                      }
                    />
                    <CommandList>
                      {pickerStep === "state" && isStatesLoading ? (
                        <div className="space-y-2 p-3">
                          <Skeleton className="h-7 w-full" />
                          <Skeleton className="h-7 w-5/6" />
                          <Skeleton className="h-7 w-4/5" />
                        </div>
                      ) : pickerStep === "district" &&
                        districtLocationsQuery.isLoading ? (
                        <div className="flex items-center gap-2 p-4 text-xs text-slate-600">
                          <Loader2
                            className="size-3.5 animate-spin text-[#F97316]"
                            aria-hidden="true"
                          />
                          <span>
                            {displayLang === "hi"
                              ? "ज़िले लोड हो रहे हैं…"
                              : "Loading districts…"}
                          </span>
                        </div>
                      ) : pickerStep === "district" &&
                        districtLocationsQuery.isError ? (
                        <div className="flex items-center justify-between gap-2 p-3 text-xs text-[#BE123C]">
                          <span>
                            {displayLang === "hi"
                              ? "ज़िले लोड नहीं हो पाए"
                              : "Failed to load districts"}
                          </span>
                          <button
                            type="button"
                            onClick={() => void districtLocationsQuery.refetch()}
                            className="font-bold underline"
                          >
                            {displayLang === "hi" ? "पुनः प्रयास" : "Retry"}
                          </button>
                        </div>
                      ) : (
                        <>
                          <CommandEmpty>
                            {pickText(SITE_COPY.noResultsTitle, displayLang)}
                          </CommandEmpty>

                          {pickerStep === "state" ? (
                            <CommandGroup
                              heading={formatDual(
                                "States & Union Territories",
                                "राज्य और केंद्र शासित प्रदेश",
                                displayLang,
                              )}
                            >
                              <CommandItem
                                value="all india संपूर्ण भारत"
                                onSelect={() => {
                                  onLocationChange(null, null);
                                  setPickerOpen(false);
                                }}
                              >
                                <span>
                                  {formatDual(
                                    "All India",
                                    "संपूर्ण भारत",
                                    displayLang,
                                  )}
                                </span>
                                {!selectedState ? (
                                  <Check className="ml-auto size-4 text-[#14B8A6]" />
                                ) : null}
                              </CommandItem>
                              {states.map((st) => (
                                <CommandItem
                                  key={st.code}
                                  value={`${st.nameEn} ${st.nameHi} ${st.code}`}
                                  onSelect={() => {
                                    setPendingStateCode(st.code);
                                    setPickerStep("district");
                                  }}
                                >
                                  <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                                    <span className="truncate font-medium">
                                      {displayLang === "hi" ? st.nameHi : st.nameEn}
                                      {displayLang === "both" ? (
                                        <span
                                          lang="hi"
                                          className="font-devanagari ml-1.5 text-xs text-slate-500"
                                        >
                                          {st.nameHi}
                                        </span>
                                      ) : null}
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1">
                                      {st.facilityCount !== undefined ? (
                                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                          {st.facilityCount}
                                        </span>
                                      ) : null}
                                      {st.isUnionTerritory ? (
                                        <span className="rounded bg-[#E3ECF7] px-1.5 py-0.5 text-[10px] font-bold text-[#0F1E3D]">
                                          UT
                                        </span>
                                      ) : null}
                                    </span>
                                  </span>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          ) : pendingStateObj ? (
                            <CommandGroup>
                              <CommandItem
                                value={`all ${pendingStateObj.nameEn}`}
                                onSelect={() => {
                                  onLocationChange(pendingStateObj.code, null);
                                  setPickerOpen(false);
                                }}
                              >
                                <span className="font-semibold">
                                  {formatDual(
                                    `All ${pendingStateObj.nameEn}`,
                                    `संपूर्ण ${pendingStateObj.nameHi}`,
                                    displayLang,
                                  )}
                                </span>
                              </CommandItem>
                              {pendingDistricts.map((dist) => {
                                const active =
                                  selectedState === pendingStateObj.code &&
                                  selectedDistrict === dist.nameEn;
                                return (
                                  <CommandItem
                                    key={dist.code}
                                    value={`${dist.nameEn} ${dist.nameHi}`}
                                    onSelect={() => {
                                      onLocationChange(
                                        pendingStateObj.code,
                                        dist.nameEn,
                                      );
                                      setPickerOpen(false);
                                    }}
                                  >
                                    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                                      <span className="truncate">
                                        {displayLang === "hi"
                                          ? dist.nameHi
                                          : dist.nameEn}
                                        {displayLang === "both" ? (
                                          <span
                                            lang="hi"
                                            className="font-devanagari ml-1.5 text-xs text-slate-500"
                                          >
                                            {dist.nameHi}
                                          </span>
                                        ) : null}
                                      </span>
                                      {dist.facilityCount !== undefined ? (
                                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                          {dist.facilityCount}
                                        </span>
                                      ) : null}
                                    </span>
                                    {active ? (
                                      <Check className="ml-2 size-4 shrink-0 text-[#14B8A6]" />
                                    ) : null}
                                  </CommandItem>
                                );
                              })}
                            </CommandGroup>
                          ) : null}
                        </>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {locationNotice ? (
              <p
                role="status"
                className="rounded-xl border border-[#FDBA74]/30 bg-[#1E3561]/80 px-3 py-2 text-xs leading-relaxed text-[#FDBA74]"
              >
                {locationNotice}
              </p>
            ) : null}

            {/* Mode-Specific Filter Pills */}
            <div className="space-y-2.5 pt-1">
              {mode === "nearby" ? (
                <div className="flex flex-wrap gap-2">
                  {HOSPITAL_FILTER_CHIPS.map((chip) => {
                    const Icon = CHIP_ICONS[chip.key];
                    const active = selectedFilters.includes(chip.key);
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onToggleFilter(chip.key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 overflow-visible rounded-full border px-3 py-1.5 text-xs font-semibold leading-[1.5] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]",
                          active
                            ? "border-[#14B8A6] bg-[#14B8A6]/20 text-[#5EEAD4]"
                            : "border-white/15 bg-[#1E3561] text-[#E3ECF7] hover:border-white/35 hover:bg-[#27447A]",
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span
                          className={displayLang !== "en" ? "font-devanagari" : ""}
                        >
                          {displayLang === "en" ? chip.en : null}
                          {displayLang === "hi" ? chip.hi : null}
                          {displayLang === "both" ? `${chip.en} · ${chip.hi}` : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {mode === "blood" ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
                    {BLOOD_GROUP_OPTIONS.map((grp) => {
                      const active = selectedBloodGroup === grp.value;
                      return (
                        <button
                          key={grp.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onSelectBloodGroup(active ? null : grp.value)
                          }
                          className={cn(
                            "inline-flex items-center justify-center rounded-xl border px-3 py-2 text-xs font-bold leading-normal transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F43F5E] sm:min-w-12 sm:rounded-full",
                            active
                              ? "border-[#F43F5E] bg-[#F43F5E] text-white shadow-sm"
                              : "border-white/15 bg-[#1E3561] text-[#FFE4E6] hover:border-[#F43F5E]/60 hover:bg-[#2A477E]",
                          )}
                        >
                          {grp.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {BLOOD_COMPONENT_OPTIONS.map((comp) => {
                      const active = selectedComponent === comp.value;
                      return (
                        <button
                          key={comp.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onSelectComponent(active ? null : comp.value)
                          }
                          className={cn(
                            "inline-flex items-center overflow-visible rounded-full border px-3 py-1.5 text-xs font-semibold leading-[1.5] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]",
                            active
                              ? "border-[#F97316] bg-[#F97316] text-white"
                              : "border-white/15 bg-[#1E3561]/80 text-[#CBD5E1] hover:bg-[#27447A] hover:text-white",
                          )}
                        >
                          <span
                            className={displayLang !== "en" ? "font-devanagari" : ""}
                          >
                            {displayLang === "en" ? comp.en : null}
                            {displayLang === "hi" ? comp.hi : null}
                            {displayLang === "both"
                              ? `${comp.en} · ${comp.hi}`
                              : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {mode === "doctor" ? (
                <div className="flex flex-wrap gap-2">
                  {DOCTOR_SPECIALTY_OPTIONS.map((spec) => {
                    const active = selectedSpecialty === spec.value;
                    return (
                      <button
                        key={spec.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onSelectSpecialty(active ? null : spec.value)
                        }
                        className={cn(
                          "inline-flex items-center overflow-visible rounded-full border px-3 py-1.5 text-xs font-semibold leading-[1.5] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]",
                          active
                            ? "border-[#14B8A6] bg-[#14B8A6]/20 text-[#5EEAD4]"
                            : "border-white/15 bg-[#1E3561] text-[#E3ECF7] hover:border-white/35 hover:bg-[#27447A]",
                        )}
                      >
                        <span
                          className={displayLang !== "en" ? "font-devanagari" : ""}
                        >
                          {displayLang === "en" ? spec.en : null}
                          {displayLang === "hi" ? spec.hi : null}
                          {displayLang === "both"
                            ? `${spec.en} · ${spec.hi}`
                            : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

      {/* Live Bottom Blood Ticker with Pulsing #F43F5E Indicator */}
      {comingSoonModes.includes("blood") ? null : (
          <div className="relative z-10 flex items-center gap-3 border-t border-white/10 bg-[#0B1730]/90 px-4 py-3 sm:px-6">
            <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#F43F5E]/15 px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#FDA4AF] sm:text-[11px]">
              <span className="relative flex size-2" aria-hidden="true">
                <span className="absolute inline-flex size-full rounded-full bg-[#F43F5E] opacity-75 motion-safe:animate-ping" />
                <span className="relative inline-flex size-2 rounded-full bg-[#F43F5E]" />
              </span>
              <span className={displayLang === "hi" ? "font-devanagari" : ""}>
                {pickText(SITE_COPY.tickerLabel, displayLang)}
              </span>
            </span>

            <div className="relative min-w-0 flex-1 overflow-hidden">
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-0.5 pr-8">
                {isTickerLoading && tickerItems.length === 0 ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <Skeleton
                      key={idx}
                      className="h-6 w-32 shrink-0 rounded-full bg-white/10"
                    />
                  ))
                ) : tickerItems.length > 0 ? (
                  tickerItems.map((item) => {
                    const comp = COMPONENT_SHORT[item.component];
                    const urgent =
                      item.status === "CRITICAL" || item.status === "LOW";
                    return (
                      <button
                        key={item.inventoryId}
                        type="button"
                        onClick={() => onTickerClick(item.bloodGroup)}
                        className="inline-flex shrink-0 items-center gap-1.5 overflow-visible rounded-full border border-white/10 bg-[#1E3561]/70 px-2.5 py-1 text-[11px] font-medium leading-[1.45] text-[#E3ECF7] transition-colors hover:border-[#F43F5E]/60 hover:bg-[#1E3561]"
                      >
                        <span className="font-bold text-[#FDA4AF]">
                          {item.bloodGroupLabel}
                        </span>
                        <span
                          className={displayLang === "hi" ? "font-devanagari" : ""}
                        >
                          {displayLang === "hi"
                            ? `${comp.hi} · ${item.district}`
                            : `${comp.en} · ${item.city}`}
                        </span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-bold",
                            displayLang === "hi" ? "font-devanagari" : "",
                            urgent
                              ? "bg-[#F43F5E]/25 text-[#FECDD3]"
                              : "bg-[#14B8A6]/20 text-[#99F6E4]",
                          )}
                        >
                          {displayLang === "hi"
                            ? `${item.unitsAvailable} यूनिट`
                            : `${item.unitsAvailable}u`}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <span className="text-[11px] text-[#94A3B8]">
                    {displayLang === "hi"
                      ? "उपलब्ध स्टॉक के लिए रक्त टैब खोलें"
                      : "Open Find blood to view current stock"}
                  </span>
                )}
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#0B1730] to-transparent"
              />
            </div>
          </div>
      )}
    </section>
  );
}
