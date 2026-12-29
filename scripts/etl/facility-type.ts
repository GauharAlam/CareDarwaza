import type { FacilityType } from "@prisma/client";

/** Names that only publicly run hospitals carry. */
const PUBLIC_NAME =
  /\b(GOVT|GOVERNMENT|CIVIL HOSPITAL|DISTRICT HOSPITAL|SUB[- ]?(DIVISIONAL|DISTRICT) HOSPITAL|PHC|P\.H\.C|PRIMARY HEALTH CENT(ER|RE)|CGHS|ESI HOSPITAL|RAILWAY HOSPITAL|MUNICIPAL (GENERAL )?HOSPITAL)\b/;

/**
 * Works out who runs a hospital from the source category, its care type and its
 * name. Returns null when none of them say: people choose a hospital by this
 * label, so it must never be a guess.
 */
export function mapFacilityType(
  rawCategory: string,
  rawCareType: string,
  rawName: string,
): FacilityType | null {
  const normalize = (value: string) =>
    value.toUpperCase().replace(/[_\s]+/g, " ").trim();
  const category = normalize(rawCategory);
  const text = `${category} ${normalize(rawCareType)} ${normalize(rawName)}`;

  const isPublic = /\b(PUBLIC|GOVT|GOVERNMENT)\b/.test(category);
  const isPrivate = /\b(PRIVATE|CORPORATE)\b/.test(category);

  if (/\bAIIMS\b/.test(text) || /\bTERTIARY\b/.test(category)) {
    return "AIIMS_TERTIARY";
  }
  if (!isPrivate && /\b(CHC|C\.H\.C|COMMUNITY HEALTH)\b/.test(text)) {
    return "COMMUNITY_HEALTH_CENTER";
  }
  if (isPublic) return "GOVERNMENT";
  if (/\b(TRUSTS?|CHARITABLE|NGO)\b/.test(text)) return "TRUST";
  if (isPrivate || /\b(PRIVATE|PVT|CORPORATE)\b/.test(text)) return "PRIVATE";
  if (/\bBLOOD (BANK|CENTRE)\b/.test(text)) return "BLOOD_BANK_STANDALONE";
  if (PUBLIC_NAME.test(text)) return "GOVERNMENT";
  return null;
}
