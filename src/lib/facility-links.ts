import { pickDialableNumber } from "@/lib/url-safety";
import type { FacilitySummary } from "@/lib/validators";

type LinkableFacility = Pick<
  FacilitySummary,
  | "slug"
  | "name"
  | "nameHi"
  | "addressEn"
  | "addressHi"
  | "district"
  | "state"
  | "pincode"
  | "latitude"
  | "longitude"
  | "locationApproximate"
  | "phone"
  | "emergencyPhone"
>;

export function buildDirectionsUrl(facility: LinkableFacility): string {
  // An approximate pin would send people to the wrong place: search by address.
  const query = facility.locationApproximate
    ? [
        facility.name,
        facility.addressEn,
        facility.district,
        facility.state,
        facility.pincode,
      ].join(", ")
    : `${facility.latitude},${facility.longitude}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** `origin` is the address the app is open at; without it the page link is left out. */
export function buildWhatsAppShareUrl(
  facility: LinkableFacility,
  { origin, lang }: { origin: string | null; lang: "en" | "hi" },
): string {
  const hi = lang === "hi";
  const dial = pickDialableNumber(facility.emergencyPhone, facility.phone);
  const address = hi ? facility.addressHi : facility.addressEn;
  const lines = [
    // Asterisks make the name bold in WhatsApp.
    `*${(hi ? facility.nameHi : facility.name).replace(/\*/g, "")}*`,
    `${hi ? "पता" : "Address"}: ${address}, ${facility.district}, ${facility.state} - ${facility.pincode}`,
    `${hi ? "फ़ोन" : "Phone"}: ${dial?.label ?? (hi ? "उपलब्ध नहीं" : "not available")}`,
    `${hi ? "नक्शा" : "Map"}: ${buildDirectionsUrl(facility)}`,
    origin
      ? `${hi ? "पूरी जानकारी" : "Details"}: ${origin}/hospital/${facility.slug}`
      : null,
    "",
    hi
      ? "जाने से पहले अस्पताल से पुष्टि करें। आपात स्थिति में 112 पर कॉल करें।"
      : "Please check with the hospital before you go. In an emergency, call 112.",
  ];
  const text = lines.filter((line) => line !== null).join("\n");
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
