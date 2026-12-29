import type { BilingualText } from "@/lib/i18n/types";
import type { FacilitySummary, FacilityTypeValue } from "@/lib/validators";

const FACILITY_TYPE_LABELS: Record<FacilityTypeValue, BilingualText> = {
  GOVERNMENT: { en: "Government", hi: "सरकारी" },
  PRIVATE: { en: "Private", hi: "निजी" },
  TRUST: { en: "Trust / charitable", hi: "ट्रस्ट / धर्मार्थ" },
  COMMUNITY_HEALTH_CENTER: {
    en: "Community health centre",
    hi: "सामुदायिक स्वास्थ्य केंद्र",
  },
  AIIMS_TERTIARY: { en: "AIIMS tertiary", hi: "एम्स / उच्च स्तरीय" },
  BLOOD_BANK_STANDALONE: { en: "Blood bank", hi: "रक्त केंद्र" },
};

/** Never fill in a type the source did not give: people pick a hospital by it. */
export function getFacilityTypeLabel(
  type: FacilityTypeValue | null,
): BilingualText {
  return type
    ? FACILITY_TYPE_LABELS[type]
    : { en: "Government / private: not known", hi: "सरकारी / निजी: जानकारी नहीं" };
}

export type CapabilityKey =
  | "emergency"
  | "icu"
  | "blood"
  | "delivery"
  | "sick_child"
  | "dialysis";

export interface Capability {
  key: CapabilityKey;
  label: BilingualText;
}

/**
 * Splits services into those the source lists and those it says nothing about.
 * The source never says "no", so a missing service is unknown, not absent.
 */
export function splitCapabilities({
  capabilities: c,
}: Pick<FacilitySummary, "capabilities">): {
  known: Capability[];
  unknown: Capability[];
} {
  const all: Array<Capability & { listed: boolean }> = [
    {
      key: "emergency",
      label: c.is24x7
        ? { en: "24×7 Emergency", hi: "24×7 आपातकालीन" }
        : { en: "Emergency", hi: "आपातकालीन" },
      listed: c.hasEmergency,
    },
    { key: "icu", label: { en: "ICU", hi: "आईसीयू" }, listed: c.hasIcu },
    {
      key: "blood",
      label: { en: "Blood bank", hi: "रक्त केंद्र" },
      listed: c.hasBloodBank,
    },
    {
      key: "delivery",
      label: { en: "Delivery / maternity", hi: "प्रसव सुविधा" },
      listed: c.hasDelivery,
    },
    {
      key: "sick_child",
      label: { en: "Child care", hi: "बाल रोग" },
      listed: c.hasPediatrics,
    },
    {
      key: "dialysis",
      label: { en: "Dialysis", hi: "डायलिसिस" },
      listed: c.hasDialysis,
    },
  ];
  const strip = ({ key, label }: Capability): Capability => ({ key, label });
  return {
    known: all.filter((item) => item.listed).map(strip),
    unknown: all.filter((item) => !item.listed).map(strip),
  };
}

const SINGLE_PURPOSE_NAME =
  /\b(dental|dentist|dento|orthodon\w*|eye|eyes|netra\w*|nethra\w*|ophthal\w*|vision|optical\w*|skin|cosmetic|hair|laser|fertility|ivf|diagnostics?|patholog\w*|scan|imaging|physio\w*|ayurved\w*|homoeo\w*|homeo\w*|unani|naturopath\w*|yoga|dispensary|ent|psychiatr\w*|de-?addiction)\b/i;
const GENERAL_NAME = /\b(general|multi\w*|medical college|trauma)\b/i;

/**
 * True for places such as eye or dental clinics that should not be offered as
 * the nearest help in an emergency. Judged by name, as the source has no field.
 * This holds even when they list an emergency number: it is for eyes or teeth.
 */
export function isUnlikelyForEmergency(name: string): boolean {
  return SINGLE_PURPOSE_NAME.test(name) && !GENERAL_NAME.test(name);
}
