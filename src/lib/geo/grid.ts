export const INDIA_BOUNDS = {
  minLat: 6.5,
  maxLat: 37.5,
  minLng: 68.0,
  maxLng: 97.5,
} as const;

export const CELL_SIZE_KM = 25.0;
const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG_EQ = 111.32;
const D_LAT = CELL_SIZE_KM / KM_PER_DEG_LAT;

export interface GridCellBounds {
  cellId: string;
  latIdx: number;
  lngIdx: number;
  centerLat: number;
  centerLng: number;
  halfLatDeg: number;
  halfLngDeg: number;
}

const CELL_ID_REGEX = /^g25_(-?\d{1,3})_(-?\d{1,3})$/;

export function isWithinIndiaBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= INDIA_BOUNDS.minLat &&
    lat <= INDIA_BOUNDS.maxLat &&
    lng >= INDIA_BOUNDS.minLng &&
    lng <= INDIA_BOUNDS.maxLng
  );
}

export function dLngForLat(centerLat: number): number {
  const kmPerDegLng = Math.max(
    KM_PER_DEG_LNG_EQ * Math.cos((centerLat * Math.PI) / 180),
    10.0,
  );
  return CELL_SIZE_KM / kmPerDegLng;
}

export function coordToCell(lat: number, lng: number): GridCellBounds {
  const latIdx = Math.floor(lat / D_LAT);
  const centerLat = (latIdx + 0.5) * D_LAT;
  const dLng = dLngForLat(centerLat);
  const lngIdx = Math.floor(lng / dLng);
  const centerLng = (lngIdx + 0.5) * dLng;

  return {
    cellId: `g25_${latIdx}_${lngIdx}`,
    latIdx,
    lngIdx,
    centerLat: Number(centerLat.toFixed(4)),
    centerLng: Number(centerLng.toFixed(4)),
    halfLatDeg: D_LAT / 2,
    halfLngDeg: dLng / 2,
  };
}

export function parseCellId(cellId: string): GridCellBounds | null {
  const match = CELL_ID_REGEX.exec(cellId);
  if (!match) return null;

  const latIdxRaw = match[1];
  const lngIdxRaw = match[2];
  if (latIdxRaw === undefined || lngIdxRaw === undefined) return null;

  const latIdx = Number.parseInt(latIdxRaw, 10);
  const lngIdx = Number.parseInt(lngIdxRaw, 10);
  if (!Number.isInteger(latIdx) || !Number.isInteger(lngIdx)) return null;

  const centerLat = (latIdx + 0.5) * D_LAT;
  const dLng = dLngForLat(centerLat);
  const centerLng = (lngIdx + 0.5) * dLng;

  if (!isWithinIndiaBounds(centerLat, centerLng)) return null;

  return {
    cellId: `g25_${latIdx}_${lngIdx}`,
    latIdx,
    lngIdx,
    centerLat: Number(centerLat.toFixed(4)),
    centerLng: Number(centerLng.toFixed(4)),
    halfLatDeg: D_LAT / 2,
    halfLngDeg: dLng / 2,
  };
}

export function isIslandTerritoryState(state: string): boolean {
  const normalized = state.trim().toUpperCase();
  return (
    normalized === "LD" ||
    normalized === "AN" ||
    normalized.includes("LAKSHADWEEP") ||
    normalized.includes("ANDAMAN")
  );
}

/** Great-circle distance in kilometres. */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const km = 6371.0 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(km * 100) / 100;
}
