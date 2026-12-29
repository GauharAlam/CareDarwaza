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
  phoneUnavailable: {
    en: "Phone not available",
    hi: "फ़ोन नंबर उपलब्ध नहीं",
  },
  notKnown: { en: "Not known", hi: "जानकारी नहीं" },
  bedsNotKnown: {
    en: "Bed numbers are not known. Please ask the hospital.",
    hi: "बेड की संख्या की जानकारी नहीं है। कृपया अस्पताल से पूछें।",
  },
  servicesNotKnown: {
    en: "We do not know which services this hospital has. Please ask before you go.",
    hi: "इस अस्पताल की सेवाओं की जानकारी हमारे पास नहीं है। जाने से पहले पूछ लें।",
  },
  otherServicesNotKnown: {
    en: "Not known, please ask the hospital:",
    hi: "जानकारी नहीं, कृपया अस्पताल से पूछें:",
  },
  shareWhatsApp: { en: "Share on WhatsApp", hi: "व्हाट्सऐप पर भेजें" },
  reportWrongInfo: { en: "Report wrong info", hi: "गलत जानकारी बताएँ" },
  reportInvite: {
    en: "Is something here wrong or missing? You can help others by telling us.",
    hi: "यहाँ कुछ गलत है या छूट गया है? हमें बताकर दूसरों की मदद करें।",
  },
  addPhoneNumber: {
    en: "Know the number? Tell us",
    hi: "नंबर पता है? हमें बताएँ",
  },
  emergencyLink: { en: "Emergency", hi: "आपातकाल" },
  approximateLocation: { en: "Approximate location", hi: "अनुमानित स्थान" },
  approximateLocationNote: {
    en: "The government record has no exact map position, so this hospital is placed by its PIN code area. Check the address before you travel.",
    hi: "सरकारी रिकॉर्ड में सटीक मानचित्र स्थान नहीं है, इसलिए यह अस्पताल पिन कोड क्षेत्र के अनुसार दिखाया गया है। जाने से पहले पता जाँच लें।",
  },
  comingSoon: { en: "Coming soon", hi: "जल्द आ रहा है" },
  comingSoonShort: { en: "Soon", hi: "जल्द" },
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

/**
 * Shown while a mode has neither a live provider nor stored records. Points to
 * the official source so nobody is left without a next step.
 */
export const COMING_SOON_COPY: Record<
  Exclude<DiscoveryMode, "nearby">,
  {
    title: BilingualText;
    body: BilingualText;
    linkLabel: BilingualText;
    href: string;
  }
> = {
  blood: {
    title: {
      en: "Blood search is coming soon.",
      hi: "रक्त खोज जल्द आ रही है।",
    },
    body: {
      en: "We do not have live blood stock yet. If you need blood now, check the government e-RaktKosh portal or call 104.",
      hi: "हमारे पास अभी लाइव रक्त स्टॉक नहीं है। अभी रक्त चाहिए तो सरकारी e-RaktKosh पोर्टल देखें या 104 पर कॉल करें।",
    },
    linkLabel: { en: "Open e-RaktKosh", hi: "e-RaktKosh खोलें" },
    href: "https://eraktkosh.mohfw.gov.in/",
  },
  doctor: {
    title: {
      en: "Doctor checks are coming soon.",
      hi: "डॉक्टर सत्यापन जल्द आ रहा है।",
    },
    body: {
      en: "We are not connected to the medical register yet. You can check a doctor’s registration on the National Medical Commission website.",
      hi: "हम अभी मेडिकल रजिस्टर से नहीं जुड़े हैं। डॉक्टर का पंजीकरण राष्ट्रीय चिकित्सा आयोग की वेबसाइट पर जाँच सकते हैं।",
    },
    linkLabel: { en: "Open NMC register", hi: "NMC रजिस्टर खोलें" },
    href: "https://www.nmc.org.in/information-desk/indian-medical-register/",
  },
};

export const REPORT_COPY = {
  title: { en: "Report wrong information", hi: "गलत जानकारी बताएँ" },
  intro: {
    en: "We check every report before we change anything.",
    hi: "कुछ भी बदलने से पहले हम हर सूचना की जाँच करते हैं।",
  },
  whatIsWrong: { en: "What should we correct?", hi: "क्या ठीक करना है?" },
  kindPhone: { en: "Phone number", hi: "फ़ोन नंबर" },
  kindType: { en: "Government or private", hi: "सरकारी या निजी" },
  kindOther: { en: "Something else", hi: "कुछ और" },
  phoneLabel: {
    en: "Correct phone number, with area code",
    hi: "सही फ़ोन नंबर, एरिया कोड के साथ",
  },
  phoneInvalid: {
    en: "Enter a 10-digit mobile number, or a landline with its area code.",
    hi: "10 अंकों का मोबाइल नंबर या एरिया कोड के साथ लैंडलाइन नंबर लिखें।",
  },
  typeLabel: { en: "This hospital is", hi: "यह अस्पताल है" },
  noteLabel: {
    en: "What is wrong? For example: closed, or wrong address",
    hi: "क्या गलत है? जैसे: अस्पताल बंद है, या पता गलत है",
  },
  noteInvalid: {
    en: "Write a few words so we know what to check.",
    hi: "कुछ शब्द लिखें ताकि हम जाँच सकें।",
  },
  privacy: {
    en: "Please do not write patient names or medical details.",
    hi: "कृपया मरीज़ का नाम या बीमारी की जानकारी न लिखें।",
  },
  send: { en: "Send", hi: "भेजें" },
  sending: { en: "Sending…", hi: "भेज रहे हैं…" },
  close: { en: "Close", hi: "बंद करें" },
  thanksTitle: { en: "Thank you", hi: "धन्यवाद" },
  thanksBody: {
    en: "We will check this and update the hospital if it is right.",
    hi: "हम इसकी जाँच करेंगे और सही होने पर जानकारी बदल देंगे।",
  },
} satisfies Record<string, BilingualText>;

export const EMERGENCY_COPY = {
  title: { en: "Medical emergency? Call now.", hi: "आपात स्थिति? अभी कॉल करें।" },
  callMain: { en: "Call 112", hi: "112 पर कॉल करें" },
  callMainNote: {
    en: "Ambulance, police and fire, anywhere in India",
    hi: "एम्बुलेंस, पुलिस और दमकल, पूरे भारत में",
  },
  callAmbulance: { en: "Call 108", hi: "108 पर कॉल करें" },
  callAmbulanceNote: {
    en: "Ambulance, in most states",
    hi: "एम्बुलेंस, अधिकतर राज्यों में",
  },
  tellThem: {
    en: "Tell them: the exact place and a landmark, what happened, and how many people need help.",
    hi: "उन्हें बताएँ: सही जगह और पास की पहचान, क्या हुआ, और कितने लोगों को मदद चाहिए।",
  },
  otherNumbers: { en: "Other helplines", hi: "अन्य हेल्पलाइन" },
  nearestTitle: { en: "Hospitals near you", hi: "आपके पास के अस्पताल" },
  nearestNote: {
    en: "We cannot tell if a hospital is open or has a free bed. Call before you go if you can.",
    hi: "अस्पताल खुला है या बेड खाली है, यह हमें पता नहीं। हो सके तो जाने से पहले कॉल करें।",
  },
  locationBlocked: {
    en: "We could not get your location. Type your PIN code or city.",
    hi: "आपका स्थान नहीं मिल सका। अपना पिन कोड या शहर लिखें।",
  },
  locationOutsideIndia: {
    en: "Your location seems to be outside India. Type a PIN code or city.",
    hi: "आपका स्थान भारत से बाहर लग रहा है। पिन कोड या शहर लिखें।",
  },
  searchLabel: { en: "PIN code or city", hi: "पिन कोड या शहर" },
  or: { en: "or", hi: "या" },
  loading: { en: "Finding hospitals…", hi: "अस्पताल खोज रहे हैं…" },
  listedTitle: {
    en: "Emergency service listed",
    hi: "आपातकालीन सेवा दर्ज है",
  },
  othersTitle: { en: "Other hospitals", hi: "अन्य अस्पताल" },
  othersNote: {
    en: "We do not know if these have an emergency ward.",
    hi: "इनमें आपातकालीन वार्ड है या नहीं, यह हमें पता नहीं।",
  },
  none: {
    en: "We found no hospital here. Call 112 or 108, or try a nearby city.",
    hi: "यहाँ कोई अस्पताल नहीं मिला। 112 या 108 पर कॉल करें, या पास का शहर लिखें।",
  },
  failed: {
    en: "Hospitals could not be loaded. Call 112 or 108 now.",
    hi: "अस्पताल लोड नहीं हो सके। अभी 112 या 108 पर कॉल करें।",
  },
  retry: { en: "Try again", hi: "फिर कोशिश करें" },
  directions: { en: "Directions", hi: "रास्ता देखें" },
  needBlood: { en: "Need blood?", hi: "रक्त चाहिए?" },
  allHospitals: { en: "All hospitals", hi: "सभी अस्पताल" },
} satisfies Record<string, BilingualText>;

export const EMERGENCY_HELPLINES: ReadonlyArray<{
  /** Digits to dial. */
  number: string;
  display: string;
  label: BilingualText;
}> = [
  {
    number: "102",
    display: "102",
    label: {
      en: "Ambulance for pregnant women and babies, in many states",
      hi: "गर्भवती महिला और शिशु के लिए एम्बुलेंस, कई राज्यों में",
    },
  },
  {
    number: "104",
    display: "104",
    label: {
      en: "Health advice, in many states",
      hi: "स्वास्थ्य सलाह, कई राज्यों में",
    },
  },
  {
    number: "1800116117",
    display: "1800 116 117",
    label: { en: "Poisoning help, AIIMS Delhi, 24×7", hi: "ज़हर संबंधी मदद, एम्स दिल्ली, 24×7" },
  },
  {
    number: "14416",
    display: "14416",
    label: {
      en: "Tele MANAS, mental health support, 24×7",
      hi: "टेली मानस, मानसिक स्वास्थ्य सहायता, 24×7",
    },
  },
];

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
