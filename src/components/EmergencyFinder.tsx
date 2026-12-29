"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2, LocateFixed, Navigation, Phone, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toApiLang, useFacilitiesQuery } from "@/hooks/useCareDarwazaApi";
import { isUnlikelyForEmergency } from "@/lib/facility-display";
import { buildDirectionsUrl } from "@/lib/facility-links";
import { locateVisitor } from "@/lib/geolocate";
import { EMERGENCY_COPY, SITE_COPY } from "@/lib/i18n/dictionary";
import {
  pickText,
  type BilingualText,
  type DisplayLang,
} from "@/lib/i18n/types";
import { pickDialableNumber } from "@/lib/url-safety";
import { cn } from "@/lib/utils";
import type { FacilitySummary } from "@/lib/validators";

const SEARCH_RADIUS_KM = 50;
const MAX_SHOWN = 8;
/** More than is shown, because unsuitable places are taken out afterwards. */
const FETCH_LIMIT = 50;

type Place = { lat: number; lng: number } | { q: string };

function HospitalRow({
  facility,
  displayLang,
}: {
  facility: FacilitySummary;
  displayLang: DisplayLang;
}) {
  const dial = pickDialableNumber(facility.emergencyPhone, facility.phone);
  const hindiFont = displayLang === "hi" ? "font-devanagari" : "";
  const name = displayLang === "hi" ? facility.nameHi : facility.name;
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-[#E3ECF7] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <Link
          href={`/hospital/${facility.slug}${displayLang === "both" ? "" : `?lang=${displayLang}`}`}
          className="font-serif text-lg font-semibold leading-snug text-[#0F1E3D] hover:underline"
        >
          {name}
        </Link>
        <p className="text-sm leading-relaxed text-slate-600">
          {facility.distanceKm !== null ? (
            <strong className="text-[#0F766E]">
              {facility.distanceKm.toFixed(1)} km ·{" "}
            </strong>
          ) : facility.locationApproximate ? (
            <span className={hindiFont}>
              {pickText(SITE_COPY.approximateLocation, displayLang)} ·{" "}
            </span>
          ) : null}
          {facility.district}, {facility.state} {facility.pincode}
        </p>
        {dial ? null : (
          <p className={cn("text-sm text-slate-500", hindiFont)}>
            {pickText(SITE_COPY.phoneUnavailable, displayLang)}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {dial ? (
          <Button asChild variant="navy" className="min-h-11 rounded-full">
            <a href={dial.href} aria-label={`${SITE_COPY.callNow.en} ${name}`}>
              <Phone aria-hidden="true" />
              <span className={hindiFont}>
                {pickText(SITE_COPY.callNow, displayLang)}
              </span>
            </a>
          </Button>
        ) : null}
        <Button asChild variant="outline" className="min-h-11 rounded-full">
          <a
            href={buildDirectionsUrl(facility)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${EMERGENCY_COPY.directions.en} ${name}`}
          >
            <Navigation aria-hidden="true" />
            <span className={hindiFont}>
              {pickText(EMERGENCY_COPY.directions, displayLang)}
            </span>
          </a>
        </Button>
      </div>
    </li>
  );
}

function HospitalGroup({
  title,
  note,
  facilities,
  displayLang,
}: {
  title: BilingualText;
  note?: BilingualText;
  facilities: ReadonlyArray<FacilitySummary>;
  displayLang: DisplayLang;
}) {
  if (facilities.length === 0) return null;
  const hindiFont = displayLang === "hi" ? "font-devanagari" : "";
  return (
    <div className="space-y-3">
      <div>
        <h3 className={cn("text-base font-bold text-[#0F1E3D]", hindiFont)}>
          {pickText(title, displayLang)}
        </h3>
        {note ? (
          <p className={cn("text-sm text-slate-600", hindiFont)}>
            {pickText(note, displayLang)}
          </p>
        ) : null}
      </div>
      <ul className="space-y-3">
        {facilities.map((facility) => (
          <HospitalRow
            key={facility.id}
            facility={facility}
            displayLang={displayLang}
          />
        ))}
      </ul>
    </div>
  );
}

export function EmergencyFinder({ displayLang }: { displayLang: DisplayLang }) {
  const [place, setPlace] = React.useState<Place | null>(null);
  const [searchText, setSearchText] = React.useState("");
  const [isLocating, setIsLocating] = React.useState(false);
  const [notice, setNotice] = React.useState<BilingualText | null>(null);

  const params = {
    ...(place && "q" in place ? { q: place.q } : {}),
    ...(place && "lat" in place
      ? { lat: place.lat, lng: place.lng, radiusKm: SEARCH_RADIUS_KM }
      : {}),
    lang: toApiLang(displayLang),
  };
  const enabled = place !== null;
  // Few hospitals list an emergency service, so they are looked up on their own;
  // otherwise closer clinics would push them off the list.
  const listedQuery = useFacilitiesQuery(
    { ...params, filters: ["emergency"], limit: FETCH_LIMIT },
    { enabled },
  );
  const nearbyQuery = useFacilitiesQuery(
    { ...params, limit: FETCH_LIMIT },
    { enabled },
  );

  const listed = (listedQuery.data?.data.items ?? [])
    .filter((f) => !isUnlikelyForEmergency(f.name))
    .slice(0, MAX_SHOWN);
  const others = (nearbyQuery.data?.data.items ?? [])
    .filter(
      (f) => !f.capabilities.hasEmergency && !isUnlikelyForEmergency(f.name),
    )
    .slice(0, MAX_SHOWN);

  // Results kept from the previous place must not pass for the new one.
  const isLoading =
    enabled &&
    (listedQuery.isLoading ||
      nearbyQuery.isLoading ||
      listedQuery.isPlaceholderData ||
      nearbyQuery.isPlaceholderData);
  const hasFailed = listedQuery.isError || nearbyQuery.isError;
  // One of the two lists can still help when the other could not be loaded.
  const isEmpty = listed.length === 0 && others.length === 0;

  const handleLocate = async () => {
    setNotice(null);
    setIsLocating(true);
    const result = await locateVisitor();
    setIsLocating(false);
    if (result.ok) setPlace({ lat: result.lat, lng: result.lng });
    else {
      setNotice(
        result.reason === "outside_india"
          ? EMERGENCY_COPY.locationOutsideIndia
          : EMERGENCY_COPY.locationBlocked,
      );
    }
  };

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const q = searchText.trim();
    if (q.length < 2) return;
    setNotice(null);
    setPlace({ q });
  };

  const hindiFont = displayLang === "hi" ? "font-devanagari" : "";

  return (
    <section aria-labelledby="nearest-heading" className="space-y-4">
      <div className="space-y-1">
        <h2
          id="nearest-heading"
          className={cn(
            "font-serif text-2xl font-semibold leading-snug text-[#0F1E3D]",
            hindiFont,
          )}
        >
          {pickText(EMERGENCY_COPY.nearestTitle, displayLang)}
          {displayLang === "both" ? (
            <span
              lang="hi"
              className="font-devanagari block text-base font-medium leading-[1.5] text-[#C2410C]"
            >
              {EMERGENCY_COPY.nearestTitle.hi}
            </span>
          ) : null}
        </h2>
        <p className={cn("text-sm leading-relaxed text-slate-600", hindiFont)}>
          {pickText(EMERGENCY_COPY.nearestNote, displayLang)}
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button
          type="button"
          size="lg"
          variant="navy"
          onClick={() => void handleLocate()}
          disabled={isLocating}
          className="rounded-full"
        >
          {isLocating ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <LocateFixed aria-hidden="true" />
          )}
          <span className={hindiFont}>
            {pickText(
              isLocating ? SITE_COPY.locating : SITE_COPY.useLocation,
              displayLang,
            )}
          </span>
        </Button>
        <span className={cn("text-center text-sm text-slate-500", hindiFont)}>
          {pickText(EMERGENCY_COPY.or, displayLang)}
        </span>
        <form
          role="search"
          onSubmit={handleSearch}
          className="flex min-w-0 flex-1 items-center gap-2"
        >
          <input
            type="search"
            enterKeyHint="search"
            maxLength={100}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            aria-label={pickText(EMERGENCY_COPY.searchLabel, displayLang)}
            placeholder={pickText(EMERGENCY_COPY.searchLabel, displayLang)}
            className={cn(
              "min-h-11 w-full min-w-0 rounded-full border border-[#CBD5E1] bg-white px-4 text-base text-[#0F1E3D] placeholder:text-slate-500 focus-visible:border-[#F97316] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40",
              hindiFont,
            )}
          />
          <Button
            type="submit"
            variant="outline"
            className="min-h-11 rounded-full"
            aria-label={pickText(SITE_COPY.searchButton, displayLang)}
          >
            <Search aria-hidden="true" />
          </Button>
        </form>
      </div>

      <div aria-live="polite" className={cn("space-y-6", hindiFont)}>
        {notice ? (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            {pickText(notice, displayLang)}
          </p>
        ) : null}
        {enabled && hasFailed ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-xl border border-[#F43F5E]/30 bg-[#F43F5E]/10 px-4 py-3 text-sm font-semibold text-[#BE123C]"
          >
            <span className="min-w-0 flex-1">
              {pickText(EMERGENCY_COPY.failed, displayLang)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              onClick={() => {
                if (listedQuery.isError) void listedQuery.refetch();
                if (nearbyQuery.isError) void nearbyQuery.refetch();
              }}
            >
              {pickText(EMERGENCY_COPY.retry, displayLang)}
            </Button>
          </div>
        ) : null}
        {!enabled ? null : isLoading ? (
          <p className="flex items-center gap-2 text-sm font-medium text-slate-600">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {pickText(EMERGENCY_COPY.loading, displayLang)}
          </p>
        ) : isEmpty ? (
          hasFailed ? null : (
            <p className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 text-sm font-medium text-[#0F1E3D]">
              {pickText(EMERGENCY_COPY.none, displayLang)}
            </p>
          )
        ) : (
          <>
            <HospitalGroup
              title={EMERGENCY_COPY.listedTitle}
              facilities={listed}
              displayLang={displayLang}
            />
            <HospitalGroup
              title={EMERGENCY_COPY.othersTitle}
              note={EMERGENCY_COPY.othersNote}
              facilities={others}
              displayLang={displayLang}
            />
          </>
        )}
      </div>
    </section>
  );
}
