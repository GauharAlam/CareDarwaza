import { isWithinIndiaBounds } from "@/lib/geo/grid";

export type LocateResult =
  | { ok: true; lat: number; lng: number }
  | { ok: false; reason: "denied" | "outside_india" };

/** Asks the browser for the visitor's position. Never rejects. */
export function locateVisitor(): Promise<LocateResult> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ ok: false, reason: "denied" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude: lat, longitude: lng } }) =>
        resolve(
          isWithinIndiaBounds(lat, lng)
            ? { ok: true, lat, lng }
            : { ok: false, reason: "outside_india" },
        ),
      () => resolve({ ok: false, reason: "denied" }),
      { timeout: 8000, maximumAge: 60_000 },
    );
  });
}
