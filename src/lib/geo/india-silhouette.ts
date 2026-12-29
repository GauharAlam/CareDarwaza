import { coordToCell, dLngForLat, INDIA_BOUNDS } from "./grid";

export type LatLngTuple = readonly [lat: number, lng: number];

/**
 * Simplified geographic polygons tracing India's mainland outline
 * (including Jammu & Kashmir, Ladakh, Gujarat, coastal peninsula, and Northeast)
 * plus Lakshadweep and Andaman & Nicobar island chains.
 * Used purely to generate the ~25 km visual dot-matrix backdrop offline.
 */
export const INDIA_MAINLAND_POLYGON: ReadonlyArray<LatLngTuple> = [
  // Gujarat Kutch & Saurashtra
  [23.72, 68.18],
  [22.88, 69.05],
  [22.62, 69.75],
  [22.36, 68.96],
  [21.62, 69.58],
  [20.88, 70.40],
  [20.72, 70.95],
  [21.65, 72.16],
  [21.15, 72.62],
  [20.12, 72.76],
  // West coast (Maharashtra, Goa, Karnataka, Kerala)
  [19.05, 72.81],
  [17.95, 72.98],
  [16.99, 73.28],
  [15.42, 73.78],
  [14.78, 74.12],
  [13.34, 74.68],
  [12.86, 74.82],
  [11.86, 75.36],
  [10.02, 76.19],
  [8.88, 76.58],
  [8.08, 77.55],
  // East coast (Tamil Nadu, Andhra Pradesh, Odisha, West Bengal)
  [8.42, 78.12],
  [9.28, 79.31],
  [10.30, 79.88],
  [11.94, 79.84],
  [13.08, 80.29],
  [14.44, 80.12],
  [15.80, 80.42],
  [16.18, 81.15],
  [17.02, 82.28],
  [17.70, 83.31],
  [18.80, 84.56],
  [19.78, 85.82],
  [20.28, 86.72],
  [21.56, 87.12],
  [21.64, 87.72],
  [21.58, 88.95],
  // West Bengal / Bangladesh border ascending to Siliguri corridor
  [22.45, 89.08],
  [23.38, 88.78],
  [24.30, 88.35],
  [25.25, 88.98],
  [26.25, 88.12],
  [26.62, 88.95],
  [26.42, 89.84],
  // Northeast Seven Sisters (Meghalaya, Tripura, Mizoram, Manipur, Nagaland, Arunachal)
  [25.55, 89.86],
  [25.18, 90.35],
  [25.14, 92.22],
  [24.38, 92.34],
  [23.70, 91.26],
  [22.98, 91.58],
  [23.95, 92.22],
  [22.02, 92.88],
  [22.72, 93.28],
  [23.85, 93.42],
  [24.05, 94.15],
  [24.85, 94.68],
  [25.68, 94.96],
  [26.68, 95.36],
  [27.18, 96.22],
  [27.95, 97.38],
  [28.55, 96.72],
  [29.18, 96.08],
  [28.72, 94.88],
  [27.96, 93.75],
  [27.88, 92.35],
  [27.58, 91.68],
  [26.88, 92.05],
  [26.78, 89.84],
  // Sikkim
  [27.16, 88.94],
  [27.88, 88.88],
  [28.10, 88.55],
  [27.62, 88.06],
  // Bihar, UP, Uttarakhand, Himachal border (Nepal & Tibet)
  [26.55, 87.92],
  [26.46, 86.42],
  [26.88, 85.08],
  [27.46, 83.48],
  [27.95, 81.95],
  [28.88, 80.12],
  [29.75, 80.32],
  [30.35, 80.98],
  [30.86, 79.95],
  [31.42, 78.92],
  [32.16, 78.68],
  // Ladakh & Jammu & Kashmir crown
  [32.86, 79.48],
  [33.84, 79.02],
  [34.58, 79.55],
  [35.22, 79.92],
  [35.92, 79.58],
  [36.12, 77.72],
  [36.85, 76.22],
  [37.08, 74.65],
  [36.45, 73.12],
  [35.42, 72.76],
  [34.62, 73.72],
  [33.65, 73.88],
  [32.68, 74.66],
  // Punjab, Rajasthan, Gujarat western border
  [32.22, 75.15],
  [31.78, 74.62],
  [30.42, 73.96],
  [29.22, 73.05],
  [27.88, 70.95],
  [27.08, 69.52],
  [26.15, 70.25],
  [25.25, 70.95],
  [24.48, 70.95],
  [24.22, 68.78],
];

/** Key island coordinates rendered cleanly on the dot matrix */
export const LAKSHADWEEP_DOTS: ReadonlyArray<{
  lat: number;
  lng: number;
  labelEn: string;
  labelHi: string;
}> = [
  { lat: 11.72, lng: 72.76, labelEn: "Chetlat", labelHi: "चेटलाट" },
  { lat: 11.24, lng: 72.78, labelEn: "Amini", labelHi: "अमिनी" },
  { lat: 10.83, lng: 72.19, labelEn: "Agatti", labelHi: "अगत्ती" },
  { lat: 10.57, lng: 72.64, labelEn: "Kavaratti", labelHi: "कावरत्ती" },
  { lat: 10.08, lng: 73.63, labelEn: "Kalpeni", labelHi: "कलपेनी" },
  { lat: 8.29, lng: 73.05, labelEn: "Minicoy", labelHi: "मिनिकॉय" },
];

export const ANDAMAN_NICOBAR_DOTS: ReadonlyArray<{
  lat: number;
  lng: number;
  labelEn: string;
  labelHi: string;
}> = [
  { lat: 13.42, lng: 92.92, labelEn: "Diglipur (North Andaman)", labelHi: "दिगलीपुर (उत्तर अंडमान)" },
  { lat: 12.92, lng: 92.88, labelEn: "Mayabunder", labelHi: "मायाबंदर" },
  { lat: 12.50, lng: 92.78, labelEn: "Rangat", labelHi: "रंगत" },
  { lat: 12.02, lng: 92.96, labelEn: "Havelock (Swaraj Dweep)", labelHi: "स्वराज द्वीप" },
  { lat: 11.62, lng: 92.73, labelEn: "Port Blair (South Andaman)", labelHi: "पोर्ट ब्लेयर" },
  { lat: 10.74, lng: 92.54, labelEn: "Little Andaman", labelHi: "लिटिल अंडमान" },
  { lat: 9.16, lng: 92.78, labelEn: "Car Nicobar", labelHi: "कार निकोबार" },
  { lat: 8.05, lng: 93.52, labelEn: "Kamorta / Nancowry", labelHi: "कमोर्टा" },
  { lat: 7.01, lng: 93.89, labelEn: "Campbell Bay (Great Nicobar)", labelHi: "कैंपबेल बे" },
];

export function isPointInPolygon(
  lat: number,
  lng: number,
  polygon: ReadonlyArray<LatLngTuple>,
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) continue;
    const yi = pi[0];
    const xi = pi[1];
    const yj = pj[0];
    const xj = pj[1];

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export interface SilhouetteDot {
  cellId: string;
  lat: number;
  lng: number;
}

let cachedSilhouetteDots: ReadonlyArray<SilhouetteDot> | null = null;

/**
 * Every 25 km cell inside India, on the same grid as `/api/map/grid`, so the
 * map can show areas without hospitals as faint dots in the same pattern.
 */
export function getIndiaSilhouetteDots(): ReadonlyArray<SilhouetteDot> {
  if (cachedSilhouetteDots) return cachedSilhouetteDots;

  const dots = new Map<string, SilhouetteDot>();
  const add = (lat: number, lng: number) => {
    const cell = coordToCell(lat, lng);
    dots.set(cell.cellId, {
      cellId: cell.cellId,
      lat: cell.centerLat,
      lng: cell.centerLng,
    });
    return cell;
  };

  let lat = coordToCell(INDIA_BOUNDS.minLat, INDIA_BOUNDS.minLng).centerLat;
  while (lat <= INDIA_BOUNDS.maxLat) {
    const stepLng = dLngForLat(lat);
    let lng = coordToCell(lat, INDIA_BOUNDS.minLng).centerLng;
    while (lng <= INDIA_BOUNDS.maxLng) {
      if (isPointInPolygon(lat, lng, INDIA_MAINLAND_POLYGON)) add(lat, lng);
      lng += stepLng;
    }
    lat += coordToCell(lat, INDIA_BOUNDS.minLng).halfLatDeg * 2;
  }
  for (const island of [...LAKSHADWEEP_DOTS, ...ANDAMAN_NICOBAR_DOTS]) {
    add(island.lat, island.lng);
  }

  cachedSilhouetteDots = [...dots.values()];
  return cachedSilhouetteDots;
}

export function getCellCenterForCoord(lat: number, lng: number) {
  return coordToCell(lat, lng);
}
