import type { BilingualText } from "./types";
import type {
  BloodComponentEnum,
  BloodGroupEnum,
  DiscoveryMode,
  FacilityFilterChip,
} from "@/lib/validators";

export const SITE_COPY = {
  brandName: "CareDarwaza",
  tagline: "FIND • CARE • HEALTHIER INDIA",
  previewBadge: {
    en: "Preview dataset · Live APIs wire next",
    hi: "पूर्वावलोकन डेटा · लाइव एपीआई अगला चरण",
  },
  searchButton: { en: "Search", hi: "खोजें" },
  useLocation: { en: "Use my location", hi: "मेरा स्थान उपयोग करें" },
  locating: { en: "Locating…", hi: "स्थान खोज रहे हैं…" },
  locationDenied: {
    en: "Location blocked — pick a state and district or enter a PIN code.",
    hi: "स्थान अनुमति नहीं मिली — राज्य/ज़िला चुनें या पिन कोड दर्ज करें।",
  },
  locationOutsideIndia: {
    en: "Detected location is outside India. Showing all-India coverage.",
    hi: "पहचाना गया स्थान भारत के बाहर है। संपूर्ण भारत के परिणाम दिखा रहे हैं।",
  },
  locationActive: { en: "Near your location", hi: "आपके स्थान के पास" },
  pickStateDistrict: {
    en: "or pick your state and district",
    hi: "या अपना राज्य और ज़िला चुनें",
  },
  allIndia: { en: "All India", hi: "संपूर्ण भारत" },
  clearFilters: { en: "Clear filters", hi: "फ़िल्टर हटाएँ" },
  clearCell: { en: "Clear map cell", hi: "मानचित्र क्षेत्र हटाएँ" },
  searchShortcutHint: { en: "Press / to search", hi: "खोजने हेतु / दबाएँ" },
  noResultsTitle: {
    en: "No matching records found",
    hi: "कोई मेल खाने वाला रिकॉर्ड नहीं मिला",
  },
  noResultsBody: {
    en: "Try clearing a filter pill, widening the map cell, or selecting another state/district.",
    hi: "कोई फ़िल्टर हटाएँ, मानचित्र क्षेत्र साफ़ करें, या दूसरा राज्य/ज़िला चुनें।",
  },
  mapTitle: {
    en: "India 25 km Health Grid",
    hi: "भारत 25 किमी स्वास्थ्य ग्रिड",
  },
  mapSubtitle: {
    en: "Pre-binned cells • incl. Lakshadweep & A&N",
    hi: "प्री-बिन्ड सेल • लक्षद्वीप व अंडमान-निकोबार सहित",
  },
  legendFacilities: { en: "Facilities", hi: "अस्पताल/केंद्र" },
  legendBlood: { en: "Blood centres", hi: "रक्त केंद्र" },
  legendSelected: { en: "Active cell", hi: "चयनित क्षेत्र" },
  viewDetails: { en: "View details", hi: "विवरण देखें" },
  callNow: { en: "Call", hi: "कॉल करें" },
  verified: { en: "Verified", hi: "सत्यापित" },
  ayushman: { en: "PM-JAY", hi: "आयुष्मान" },
  staleWarning: {
    en: "Older update — call to confirm",
    hi: "पुराना अपडेट — फोन से पुष्टि करें",
  },
  tickerLabel: { en: "LIVE BLOOD", hi: "लाइव रक्त" },
  drawerCloseHint: { en: "Close details", hi: "विवरण बंद करें" },
  helplineTitle: {
    en: "24×7 India Emergency Helplines",
    hi: "24×7 राष्ट्रीय आपातकालीन हेल्पलाइन",
  },
} satisfies Record<string, string | BilingualText>;

export const MODE_COPY: Record<
  DiscoveryMode,
  {
    tabEn: string;
    tabHi: string;
    headlineEn: string;
    subheadingHi: string;
    summaryEn: (count: number) => string;
    summaryHi: (count: number) => string;
    placeholderEn: string;
    placeholderHi: string;
  }
> = {
  nearby: {
    tabEn: "Hospitals near me",
    tabHi: "पास में",
    headlineEn: "Find trusted care closest to you.",
    subheadingHi: "अपने पास भरोसेमंद अस्पताल और आपातकालीन सेवा खोजें।",
    summaryEn: (n) => `${n.toLocaleString("en-IN")} mapped facilities across states & islands`,
    summaryHi: (n) => `राज्यों व द्वीपों में ${n.toLocaleString("en-IN")} सूचीबद्ध स्वास्थ्य केंद्र`,
    placeholderEn: "Hospital, PIN code, or city…",
    placeholderHi: "अस्पताल, पिन कोड या शहर…",
  },
  blood: {
    tabEn: "Find blood",
    tabHi: "रक्त",
    headlineEn: "Locate live blood stock fast.",
    subheadingHi: "आस-पास के रक्त केंद्रों में उपलब्ध यूनिट की तुरंत जाँच करें।",
    summaryEn: (n) => `${n.toLocaleString("en-IN")} blood-stock entries with freshness timestamps`,
    summaryHi: (n) => `अद्यतन समय के साथ ${n.toLocaleString("en-IN")} रक्त स्टॉक प्रविष्टियाँ`,
    placeholderEn: "Blood centre, city, or PIN code…",
    placeholderHi: "रक्त केंद्र, शहर या पिन कोड…",
  },
  doctor: {
    tabEn: "Check a doctor",
    tabHi: "डॉक्टर",
    headlineEn: "Verify a doctor’s registration.",
    subheadingHi: "डॉक्टर का NMC या राज्य मेडिकल काउंसिल पंजीकरण सत्यापित करें।",
    summaryEn: (n) => `${n.toLocaleString("en-IN")} registry records indexed for instant check`,
    summaryHi: (n) => `तुरंत जाँच के लिए ${n.toLocaleString("en-IN")} पंजीकृत डॉक्टर रिकॉर्ड`,
    placeholderEn: "Doctor name, NMC/SMC reg. no. (e.g. DMC-48219), or city…",
    placeholderHi: "डॉक्टर का नाम, NMC/SMC पंजीकरण सं. या शहर…",
  },
};

export const HOSPITAL_FILTER_CHIPS: ReadonlyArray<{
  key: FacilityFilterChip;
  en: string;
  hi: string;
}> = [
  { key: "emergency", en: "Emergency", hi: "आपातकालीन" },
  { key: "icu", en: "ICU bed", hi: "आईसीयू बेड" },
  { key: "blood", en: "Blood", hi: "रक्त सुविधा" },
  { key: "delivery", en: "Delivery", hi: "प्रसव सुविधा" },
  { key: "sick_child", en: "Sick child", hi: "बीमार बच्चा" },
  { key: "dialysis", en: "Dialysis", hi: "डायलिसिस" },
];

export const BLOOD_GROUP_OPTIONS: ReadonlyArray<{
  value: BloodGroupEnum;
  label: string;
}> = [
  { value: "A_POS", label: "A+" },
  { value: "A_NEG", label: "A-" },
  { value: "B_POS", label: "B+" },
  { value: "B_NEG", label: "B-" },
  { value: "AB_POS", label: "AB+" },
  { value: "AB_NEG", label: "AB-" },
  { value: "O_POS", label: "O+" },
  { value: "O_NEG", label: "O-" },
];

export const BLOOD_COMPONENT_OPTIONS: ReadonlyArray<{
  value: BloodComponentEnum;
  en: string;
  hi: string;
}> = [
  { value: "WHOLE_BLOOD", en: "Whole Blood", hi: "संपूर्ण रक्त" },
  { value: "PRBC", en: "PRBC", hi: "पीआरबीसी" },
  { value: "PLATELETS", en: "Platelets", hi: "प्लेटलेट्स" },
  { value: "PLASMA", en: "Plasma", hi: "प्लाज़्मा" },
];

export const DOCTOR_SPECIALTY_OPTIONS: ReadonlyArray<{
  value: string;
  en: string;
  hi: string;
}> = [
  { value: "Cardiology", en: "Cardiology", hi: "हृदय रोग" },
  { value: "Paediatrics", en: "Paediatrics", hi: "बाल रोग" },
  { value: "Obstetrics & Gynaecology", en: "OB-GYN", hi: "प्रसूति एवं स्त्री रोग" },
  { value: "Nephrology", en: "Nephrology", hi: "गुर्दा रोग" },
  { value: "General Medicine", en: "General Medicine", hi: "सामान्य चिकित्सा" },
  { value: "Emergency Medicine", en: "Emergency", hi: "आपातकालीन चिकित्सा" },
  { value: "Neurology", en: "Neurology", hi: "न्यूरोलॉजी" },
  { value: "Orthopaedics", en: "Orthopaedics", hi: "हड्डी रोग" },
];

export const FEATURE_PILLARS: ReadonlyArray<{
  id: "grid" | "blood" | "doctor";
  title: BilingualText;
  description: BilingualText;
  accent: "teal" | "coral" | "crimson";
}> = [
  {
    id: "grid",
    title: {
      en: "Every District & Island Mapped",
      hi: "हर ज़िला और द्वीप मानचित्र पर",
    },
    description: {
      en: "Pre-binned 25 km cells keep discovery fast from Ladakh and Arunachal to Lakshadweep and Andaman & Nicobar—never shipping raw table dumps to the browser.",
      hi: "लद्दाख और अरुणाचल से लक्षद्वीप व अंडमान-निकोबार तक 25 किमी प्री-बिन्ड ग्रिड से तेज़ और सटीक अस्पताल खोज।",
    },
    accent: "teal",
  },
  {
    id: "blood",
    title: {
      en: "Timestamped Blood Availability",
      hi: "समय-चिह्नित रक्त उपलब्धता",
    },
    description: {
      en: "Filter all 8 blood groups and 4 components with clear unit counts, freshness indicators, and honest call-to-confirm alerts when stock feeds age.",
      hi: "सभी 8 ब्लड ग्रुप और 4 कंपोनेंट की उपलब्ध यूनिट, ताज़गी समय और पुराने डेटा पर कॉल चेतावनी के साथ।",
    },
    accent: "crimson",
  },
  {
    id: "doctor",
    title: {
      en: "Council-First Doctor Checks",
      hi: "काउंसिल-आधारित डॉक्टर सत्यापन",
    },
    description: {
      en: "Verify NMC and State Medical Council registration numbers alongside specialties and hospital affiliations—clearly distinguishing registry status.",
      hi: "NMC व राज्य मेडिकल काउंसिल पंजीकरण संख्या, विशेषज्ञता और संबद्ध अस्पताल के साथ स्पष्ट सत्यापन बैज।",
    },
    accent: "coral",
  },
];

export const MAP_REGION_PRESETS: ReadonlyArray<{
  id: string;
  en: string;
  hi: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}> = [
  { id: "all", en: "All India", hi: "संपूर्ण भारत", minLat: 6.5, maxLat: 37.5, minLng: 68.0, maxLng: 97.5 },
  { id: "north", en: "North", hi: "उत्तर", minLat: 24.5, maxLat: 37.5, minLng: 72.0, maxLng: 84.5 },
  { id: "west", en: "West", hi: "पश्चिम", minLat: 15.0, maxLat: 26.0, minLng: 68.0, maxLng: 77.5 },
  { id: "south", en: "South", hi: "दक्षिण", minLat: 7.5, maxLat: 19.5, minLng: 73.0, maxLng: 83.5 },
  { id: "east", en: "East & NE", hi: "पूर्व व पूर्वोत्तर", minLat: 19.0, maxLat: 29.8, minLng: 83.0, maxLng: 97.5 },
  { id: "ld", en: "Lakshadweep", hi: "लक्षद्वीप", minLat: 7.6, maxLat: 12.9, minLng: 71.0, maxLng: 74.8 },
  { id: "an", en: "A&N Islands", hi: "अंडमान-निकोबार", minLat: 6.5, maxLat: 14.3, minLng: 91.5, maxLng: 94.6 },
];
