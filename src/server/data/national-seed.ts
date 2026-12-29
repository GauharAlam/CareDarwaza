import { findStateMeta, INDIA_STATES_AND_UTS } from "@/data/states-metadata";
import { coordToCell, isIslandTerritoryState, isWithinIndiaBounds } from "@/lib/geo/grid";
import {
  ANDAMAN_NICOBAR_DOTS,
  INDIA_MAINLAND_POLYGON,
  isPointInPolygon,
  LAKSHADWEEP_DOTS,
} from "@/lib/geo/india-silhouette";
import type {
  BloodComponentEnum,
  BloodGroupEnum,
  FacilityTypeValue,
  VerificationStatusValue,
} from "@/lib/validators";

export type SeedBloodCentreCategory =
  | "GOVERNMENT"
  | "PRIVATE"
  | "RED_CROSS"
  | "CHARITABLE"
  | "HOSPITAL_ATTACHED";

export type SeedStockStatus = "AVAILABLE" | "LOW" | "CRITICAL" | "UNAVAILABLE";

export interface SeedFacility {
  id: string;
  slug: string;
  hfrId: string;
  name: string;
  nameHi: string;
  taglineEn: string;
  taglineHi: string;
  facilityType: FacilityTypeValue;
  addressEn: string;
  addressHi: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string;
  emergencyPhone: string | null;
  website: string | null;
  isVerified: boolean;
  verifiedAt: string | null;
  hasEmergency: boolean;
  hasIcu: boolean;
  hasBloodBank: boolean;
  hasDelivery: boolean;
  hasPediatrics: boolean;
  hasDialysis: boolean;
  is24x7: boolean;
  ayushmanEmpaneled: boolean;
  abdmIntegrated: boolean;
  totalBeds: number;
  icuBeds: number;
  ventilators: number;
  schemes: string[];
  specialties: string[];
  rating: number | null;
  source: string;
  sourceDatasetId: string;
  sourceRecordId: string;
  license: string;
  ingestedAt: string;
}

export interface SeedBloodCentre {
  id: string;
  slug: string;
  externalCode: string;
  facilityId: string | null;
  name: string;
  nameHi: string;
  category: SeedBloodCentreCategory;
  addressEn: string;
  addressHi: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  phone: string;
  emergencyPhone: string | null;
  licenseNumber: string;
  is24x7: boolean;
  isVerified: boolean;
  source: string;
  lastSyncedAt: string;
}

export interface SeedBloodStock {
  id: string;
  bloodCentreId: string;
  bloodGroup: BloodGroupEnum;
  component: BloodComponentEnum;
  componentSubtype: string | null;
  unitsAvailable: number;
  status: SeedStockStatus;
  source: string;
  lastUpdatedAt: string;
}

export interface SeedDoctor {
  id: string;
  registrationNumber: string;
  councilCode: string;
  councilNameEn: string;
  councilNameHi: string;
  hprIdPublic: string | null;
  fullName: string;
  fullNameHi: string;
  specialty: string;
  specialtyHi: string;
  qualifications: string[];
  registrationYear: number;
  verificationStatus: VerificationStatusValue;
  city: string;
  district: string;
  state: string;
  facilityId: string | null;
  roleEn: string;
  roleHi: string;
  source: string;
  lastVerifiedAt: string | null;
}

export interface SeedMapGridCell {
  cellId: string;
  latIdx: number;
  lngIdx: number;
  centerLat: number;
  centerLng: number;
  primaryState: string;
  primaryDistrict: string;
  primaryDistrictHi: string;
  facilityCount: number;
  verifiedCount: number;
  emergencyCount: number;
  bloodBankCount: number;
  icuCount: number;
  deliveryCount: number;
  pediatricsCount: number;
  dialysisCount: number;
  isIsland: boolean;
}

export interface NationalSeedDataset {
  facilities: SeedFacility[];
  bloodCentres: SeedBloodCentre[];
  bloodStocks: SeedBloodStock[];
  doctors: SeedDoctor[];
  mapGridCells: SeedMapGridCell[];
}

/**
 * Compact tuple definition:
 * [id, slug, hfrId, name, nameHi, type, stateCode, district, city, pincode, lat, lng, phone, emergPhone, beds, icuBeds, flags, verified, ayushman, abdm, rating, addressEn, addressHi]
 * flags string chars: E=emergency, I=icu, B=bloodBank, D=delivery, P=pediatrics, K=dialysis, 7=24x7
 */
type FacilityTuple = readonly [
  id: string,
  slug: string,
  hfrId: string,
  name: string,
  nameHi: string,
  type: FacilityTypeValue,
  stateCode: string,
  district: string,
  city: string,
  pincode: string,
  lat: number,
  lng: number,
  phone: string,
  emergPhone: string | null,
  beds: number,
  icuBeds: number,
  flags: string,
  verified: boolean,
  ayushman: boolean,
  abdm: boolean,
  rating: number,
  addressEn: string,
  addressHi: string,
];

const FACILITY_TUPLES: ReadonlyArray<FacilityTuple> = [
  // Delhi (DL) — 6 facilities
  ["fac_aiims_del", "aiims-new-delhi", "IN0710000123", "All India Institute of Medical Sciences (AIIMS), New Delhi", "अखिल भारतीय आयुर्विज्ञान संस्थान (एम्स), नई दिल्ली", "AIIMS_TERTIARY", "DL", "New Delhi", "New Delhi", "110029", 28.5672, 77.2100, "+91-11-26588500", "+91-11-26588700", 2478, 240, "EIBDPK7", true, true, true, 4.7, "Sri Aurobindo Marg, Ansari Nagar, New Delhi", "श्री अरबिंदो मार्ग, अंसारी नगर, नई दिल्ली"],
  ["fac_safdarjung", "safdarjung-hospital-new-delhi", "IN0710000148", "Vardhman Mahavir & Safdarjung Hospital", "वर्धमान महावीर एवं सफदरजंग अस्पताल", "GOVERNMENT", "DL", "New Delhi", "New Delhi", "110029", 28.5698, 77.2063, "+91-11-26165060", "+91-11-26730000", 1531, 128, "EIBDPK7", true, true, true, 4.4, "Ansari Nagar East, Ring Road, New Delhi", "अंसारी नगर पूर्व, रिंग रोड, नई दिल्ली"],
  ["fac_lnjp_del", "lnjp-hospital-new-delhi", "IN0710000172", "Lok Nayak Jai Prakash Narayan Hospital", "लोक नायक जयप्रकाश नारायण अस्पताल", "GOVERNMENT", "DL", "Central Delhi", "New Delhi", "110002", 28.6384, 77.2392, "+91-11-23232400", "+91-11-23236000", 2000, 160, "EIBDPK7", true, true, true, 4.2, "Jawaharlal Nehru Marg, Delhi Gate, New Delhi", "जवाहरलाल नेहरू मार्ग, दिल्ली गेट, नई दिल्ली"],
  ["fac_rml_del", "rml-hospital-new-delhi", "IN0710000195", "ABVIMS & Dr. Ram Manohar Lohia Hospital", "डॉ. राम मनोहर लोहिया अस्पताल, नई दिल्ली", "GOVERNMENT", "DL", "New Delhi", "New Delhi", "110001", 28.6254, 77.1995, "+91-11-23404286", "+91-11-23365525", 1420, 118, "EIBDPK7", true, true, true, 4.3, "Baba Kharak Singh Marg, Connaught Place, New Delhi", "बाबा खड़क सिंह मार्ग, कनॉट प्लेस, नई दिल्ली"],
  ["fac_gtb_del", "gtb-hospital-delhi", "IN0710000231", "Guru Teg Bahadur Hospital", "गुरु तेग बहादुर अस्पताल, दिल्ली", "GOVERNMENT", "DL", "Central Delhi", "Delhi", "110095", 28.6844, 77.3095, "+91-11-22586262", "+91-11-22588383", 1500, 96, "EIBDPK7", true, true, true, 4.1, "Tahirpur Road, Dilshad Garden, Delhi", "ताहिरपुर रोड, दिलशाद गार्डन, दिल्ली"],
  ["fac_max_saket", "max-super-speciality-saket", "IN0710000310", "Max Super Speciality Hospital, Saket", "मैक्स सुपर स्पेशियलिटी अस्पताल, साकेत", "PRIVATE", "DL", "South Delhi", "New Delhi", "110017", 28.5274, 77.2119, "+91-11-26515050", "+91-11-40554055", 539, 140, "EIBDPK7", true, false, true, 4.5, "1, 2 Press Enclave Road, Saket, New Delhi", "1, 2 प्रेस एन्क्लेव रोड, साकेत, नई दिल्ली"],

  // Bihar (BR) — 5 facilities (incl. AIIMS Patna & PMCH)
  ["fac_aiims_pat", "aiims-patna", "IN1010000011", "All India Institute of Medical Sciences (AIIMS), Patna", "अखिल भारतीय आयुर्विज्ञान संस्थान (एम्स), पटना", "AIIMS_TERTIARY", "BR", "Patna", "Patna", "801507", 25.5628, 85.0419, "+91-612-2451070", "+91-612-2451006", 960, 120, "EIBDPK7", true, true, true, 4.6, "Phulwarisharif, Patna, Bihar", "फुलवारीशरीफ, पटना, बिहार"],
  ["fac_pmch_pat", "pmch-patna", "IN1010000019", "Patna Medical College and Hospital (PMCH)", "पटना मेडिकल कॉलेज एवं अस्पताल (पीएमसीएच)", "GOVERNMENT", "BR", "Patna", "Patna", "800004", 25.6213, 85.1610, "+91-612-2300343", "+91-612-2300080", 1776, 98, "EIBDPK7", true, true, true, 4.0, "Ashok Rajpath, Bankipore, Patna", "अशोक राजपथ, बांकीपुर, पटना"],
  ["fac_igims_pat", "igims-patna", "IN1010000042", "Indira Gandhi Institute of Medical Sciences (IGIMS)", "इंदिरा गांधी आयुर्विज्ञान संस्थान, पटना", "GOVERNMENT", "BR", "Patna", "Patna", "800014", 25.6095, 85.0906, "+91-612-2297631", "+91-612-2297099", 1070, 92, "EIBDK7", true, true, true, 4.3, "Sheikhpura, Bailey Road, Patna", "शेखपुरा, बेली रोड, पटना"],
  ["fac_skmch_muz", "skmch-muzaffarpur", "IN1010000105", "Sri Krishna Medical College & Hospital", "श्री कृष्ण मेडिकल कॉलेज एवं अस्पताल, मुजफ्फरपुर", "GOVERNMENT", "BR", "Muzaffarpur", "Muzaffarpur", "842004", 26.1538, 85.3941, "+91-621-2230039", "+91-621-2230010", 610, 44, "EIBDP7", true, true, false, 3.8, "Uma Nagar, Bhikhanpura, Muzaffarpur", "उमा नगर, भीखनपुरा, मुजफ्फरपुर"],
  ["fac_dmch_dbg", "dmch-darbhanga", "IN1010000168", "Darbhanga Medical College & Hospital (DMCH)", "दरभंगा मेडिकल कॉलेज एवं अस्पताल", "GOVERNMENT", "BR", "Darbhanga", "Darbhanga", "846003", 26.1331, 85.9012, "+91-6272-233228", "+91-6272-233230", 860, 48, "EIBDP7", true, true, false, 3.9, "Laheriasarai, Darbhanga, Bihar", "लहेरियासराय, दरभंगा, बिहार"],
  ["fac_jlnmch_bgp", "jlnmch-bhagalpur", "IN1010000214", "Jawaharlal Nehru Medical College & Hospital", "जवाहरलाल नेहरू मेडिकल कॉलेज एवं अस्पताल, भागलपुर", "GOVERNMENT", "BR", "Bhagalpur", "Bhagalpur", "812001", 25.2528, 87.0185, "+91-641-2401078", null, 720, 42, "EIBDP7", true, true, false, 3.8, "Mayaganj, Bhagalpur, Bihar", "मायागंज, भागलपुर, बिहार"],

  // Maharashtra (MH) — 6 facilities (incl. KEM Mumbai)
  ["fac_kem_mum", "kem-hospital-mumbai", "IN2710000401", "King Edward Memorial (KEM) Hospital, Mumbai", "के.ई.एम. अस्पताल, मुंबई", "GOVERNMENT", "MH", "Mumbai", "Mumbai", "400012", 19.0028, 72.8410, "+91-22-24107000", "+91-22-24136051", 1800, 164, "EIBDPK7", true, true, true, 4.5, "Acharya Donde Marg, Parel, Mumbai", "आचार्य डोंडे मार्ग, परेल, मुंबई"],
  ["fac_tmh_mum", "tata-memorial-hospital-mumbai", "IN2710000422", "Tata Memorial Hospital", "टाटा मेमोरियल अस्पताल, मुंबई", "TRUST", "MH", "Mumbai", "Mumbai", "400012", 19.0049, 72.8432, "+91-22-24177000", "+91-22-24146937", 700, 68, "EIBK7", true, true, true, 4.8, "Dr. E Borges Road, Parel, Mumbai", "डॉ. ई बोरगेस रोड, परेल, मुंबई"],
  ["fac_sion_mum", "ltmgh-sion-hospital-mumbai", "IN2710000450", "Lokmanya Tilak Municipal General Hospital (Sion)", "लोकमान्य तिलक म्युनिसिपल जनरल अस्पताल, सायन", "GOVERNMENT", "MH", "Mumbai", "Mumbai", "400022", 19.0369, 72.8602, "+91-22-24063000", "+91-22-24076381", 1416, 110, "EIBDPK7", true, true, true, 4.3, "Dr. Babasaheb Ambedkar Rd, Sion, Mumbai", "डॉ. बाबासाहेब आंबेडकर रोड, सायन, मुंबई"],
  ["fac_sassoon_pune", "sassoon-general-hospital-pune", "IN2710000512", "Sassoon General Hospital, Pune", "ससून जनरल अस्पताल, पुणे", "GOVERNMENT", "MH", "Pune", "Pune", "411001", 18.5262, 73.8712, "+91-20-26128000", "+91-20-26127301", 1296, 92, "EIBDP7", true, true, false, 4.1, "Near Pune Railway Station, Jayprakash Narayan Rd", "पुणे रेलवे स्टेशन के पास, जयप्रकाश नारायण मार्ग"],
  ["fac_aiims_ngp", "aiims-nagpur", "IN2710000604", "AIIMS Nagpur", "अखिल भारतीय आयुर्विज्ञान संस्थान, नागपुर", "AIIMS_TERTIARY", "MH", "Nagpur", "Nagpur", "441108", 21.0363, 79.0548, "+91-712-2985560", "+91-712-2985561", 960, 108, "EIBDPK7", true, true, true, 4.6, "MIHAN, Plot No. 2, Sector 20, Nagpur", "मिहान, प्लॉट संख्या 2, सेक्टर 20, नागपुर"],
  ["fac_civ_nsk", "civil-hospital-nashik", "IN2710000711", "Nashik District Civil Hospital", "नासिक ज़िला सिविल अस्पताल", "GOVERNMENT", "MH", "Nashik", "Nashik", "422002", 20.0029, 73.7798, "+91-253-2572822", null, 500, 36, "EIBDP7", true, true, false, 3.9, "Trimbak Road, Near CBS, Nashik", "त्र्यंबक रोड, सीबीएस के पास, नासिक"],

  // Karnataka (KA) — 5 facilities (incl. NIMHANS)
  ["fac_nimhans_blr", "nimhans-bengaluru", "IN2910000101", "NIMHANS Bengaluru", "राष्ट्रीय मानसिक स्वास्थ्य और स्नायु विज्ञान संस्थान (निम्हांस)", "AIIMS_TERTIARY", "KA", "Bengaluru Urban", "Bengaluru", "560029", 12.9389, 77.5964, "+91-80-26995000", "+91-80-26995530", 1094, 88, "EIB7", true, true, true, 4.8, "Hosur Road, Lakkasandra, Bengaluru", "होसुर रोड, लक्कासांद्रा, बेंगलुरु"],
  ["fac_victoria_blr", "victoria-hospital-bengaluru", "IN2910000188", "Victoria Hospital (BMCRI)", "विक्टोरिया अस्पताल, बेंगलुरु", "GOVERNMENT", "KA", "Bengaluru Urban", "Bengaluru", "560002", 12.9634, 77.5745, "+91-80-26701150", "+91-80-26706090", 1180, 110, "EIBDPK7", true, true, true, 4.2, "Fort Road, Near City Market, Bengaluru", "फोर्ट रोड, सिटी मार्केट के पास, बेंगलुरु"],
  ["fac_nh_blr", "narayana-health-city-bengaluru", "IN2910000240", "Narayana Institute of Cardiac Sciences", "नारायण हृदय विज्ञान संस्थान, बेंगलुरु", "PRIVATE", "KA", "Bengaluru Urban", "Bengaluru", "560099", 12.8118, 77.6946, "+91-80-71222222", "+91-80-27835000", 1000, 220, "EIBK7", true, true, true, 4.6, "258/A Bommasandra Industrial Area, Hosur Rd", "258/ए बोम्मासांद्रा औद्योगिक क्षेत्र, होसुर रोड"],
  ["fac_kr_mys", "kr-hospital-mysuru", "IN2910000315", "K.R. Hospital (MMCRI), Mysuru", "के.आर. अस्पताल, मैसूरु", "GOVERNMENT", "KA", "Mysuru", "Mysuru", "570001", 12.3137, 76.6499, "+91-821-2420411", "+91-821-2423000", 1050, 74, "EIBDP7", true, true, false, 4.0, "Irwin Road, Devaraja Mohalla, Mysuru", "इरविन रोड, देवराज मोहल्ला, मैसूरु"],
  ["fac_wenlock_mlr", "wenlock-district-hospital-mangaluru", "IN2910000409", "Wenlock District Hospital, Mangaluru", "वेनलॉक ज़िला अस्पताल, मंगलुरु", "GOVERNMENT", "KA", "Dakshina Kannada", "Mangaluru", "575001", 12.8705, 74.8431, "+91-824-2425600", null, 850, 62, "EIBDPK7", true, true, true, 4.2, "Hampankatta, Mangaluru, Karnataka", "हमपनकट्टा, मंगलुरु, कर्नाटक"],
  ["fac_kims_hbl", "kims-hospital-hubballi", "IN2910000488", "Karnataka Institute of Medical Sciences (KIMS)", "कर्नाटक आयुर्विज्ञान संस्थान (किम्स), हुबली", "GOVERNMENT", "KA", "Dharwad", "Hubballi", "580021", 15.3602, 75.1342, "+91-836-2372241", null, 1200, 82, "EIBDPK7", true, true, false, 4.0, "Vidyanagar, Pune-Bengaluru Rd, Hubballi", "विद्यानगर, पुणे-बेंगलुरु रोड, हुबली"],

  // Tamil Nadu (TN) — 6 facilities (incl. CMC Vellore)
  ["fac_cmc_vlr", "cmc-vellore", "IN3310000024", "Christian Medical College (CMC), Vellore", "क्रिश्चियन मेडिकल कॉलेज (सीएमसी), वेल्लोर", "TRUST", "TN", "Vellore", "Vellore", "632004", 12.9249, 79.1353, "+91-416-2281000", "+91-416-2282010", 2900, 260, "EIBDPK7", true, true, true, 4.8, "Ida Scudder Road, Vellore, Tamil Nadu", "इडा स्कडर रोड, वेल्लोर, तमिलनाडु"],
  ["fac_rgggh_che", "rgggh-chennai", "IN3310000091", "Rajiv Gandhi Govt. General Hospital, Chennai", "राजीव गांधी राजकीय जनरल अस्पताल, चेन्नई", "GOVERNMENT", "TN", "Chennai", "Chennai", "600003", 13.0815, 80.2772, "+91-44-25305000", "+91-44-25305723", 2722, 195, "EIBDK7", true, true, true, 4.4, "EVR Periyar Salai, Park Town, Chennai", "ई.वी.आर. पेरियार सलाई, पार्क टाउन, चेन्नई"],
  ["fac_ich_che", "ich-hospital-egmore-chennai", "IN3310000118", "Institute of Child Health & Hospital for Children", "बाल स्वास्थ्य संस्थान एवं अस्पताल, एग्मोर", "GOVERNMENT", "TN", "Chennai", "Chennai", "600008", 13.0695, 80.2569, "+91-44-28191135", null, 837, 84, "EIBP7", true, true, true, 4.5, "Halls Road, Egmore, Chennai", "हॉल्स रोड, एग्मोर, चेन्नई"],
  ["fac_apollo_che", "apollo-main-hospital-chennai", "IN3310000180", "Apollo Hospitals, Greams Road", "अपोलो अस्पताल, ग्रीम्स रोड, चेन्नई", "PRIVATE", "TN", "Chennai", "Chennai", "600006", 13.0631, 80.2512, "+91-44-28290200", "+91-44-28296666", 710, 145, "EIBDPK7", true, false, true, 4.6, "21 Greams Lane, Off Greams Road, Chennai", "21 ग्रीम्स लेन, चेन्नई"],
  ["fac_grh_mdu", "government-rajaji-hospital-madurai", "IN3310000245", "Government Rajaji Hospital, Madurai", "राजकीय राजाजी अस्पताल, मदुरै", "GOVERNMENT", "TN", "Madurai", "Madurai", "625020", 9.9277, 78.1337, "+91-452-2532535", null, 2518, 130, "EIBDPK7", true, true, true, 4.2, "Panagal Road, Goripalayam, Madurai", "पनागल रोड, गोरीपालयम, मदुरै"],
  ["fac_cmch_cbe", "coimbatore-medical-college-hospital", "IN3310000319", "Coimbatore Medical College Hospital", "कोयंबटूर मेडिकल कॉलेज अस्पताल", "GOVERNMENT", "TN", "Coimbatore", "Coimbatore", "641018", 10.9964, 76.9685, "+91-422-2301393", null, 1480, 95, "EIBDPK7", true, true, true, 4.2, "Trichy Road, Gopalapuram, Coimbatore", "त्रिची रोड, गोपालपुरम, कोयंबटूर"],

  // Uttar Pradesh (UP) — 6 facilities (incl. KGMU)
  ["fac_kgmu_lko", "kgmu-lucknow", "IN0910000302", "King George's Medical University (KGMU), Lucknow", "किंग जॉर्ज चिकित्सा विश्वविद्यालय (केजीएमयू), लखनऊ", "AIIMS_TERTIARY", "UP", "Lucknow", "Lucknow", "226003", 26.8690, 80.9160, "+91-522-2257540", "+91-522-2258880", 4000, 280, "EIBDPK7", true, true, true, 4.6, "Shah Mina Road, Chowk, Lucknow", "शाह मीना रोड, चौक, लखनऊ"],
  ["fac_sgpgi_lko", "sgpgi-lucknow", "IN0910000330", "Sanjay Gandhi PGIMS (SGPGI), Lucknow", "संजय गांधी स्नातकोत्तर आयुर्विज्ञान संस्थान, लखनऊ", "AIIMS_TERTIARY", "UP", "Lucknow", "Lucknow", "226014", 26.7438, 80.9351, "+91-522-2494070", "+91-522-2494000", 1600, 185, "EIBK7", true, true, true, 4.7, "Raebareli Road, Lucknow", "रायबरेली रोड, लखनऊ"],
  ["fac_bhu_vns", "ssh-ims-bhu-varanasi", "IN0910000401", "Sir Sunderlal Hospital (IMS-BHU)", "सर सुंदरलाल अस्पताल (बीएचयू), वाराणसी", "AIIMS_TERTIARY", "UP", "Varanasi", "Varanasi", "221005", 25.2740, 82.9990, "+91-542-2369033", "+91-542-2369156", 2000, 150, "EIBDPK7", true, true, true, 4.5, "Banaras Hindu University Campus, Lanka, Varanasi", "काशी हिंदू विश्वविद्यालय परिसर, लंका, वाराणसी"],
  ["fac_lala_knp", "llr-hospital-kanpur", "IN0910000480", "Lala Lajpat Rai (Hallett) Hospital, Kanpur", "लाला लाजपत राय (हैलेट) अस्पताल, कानपुर", "GOVERNMENT", "UP", "Kanpur Nagar", "Kanpur", "208002", 26.4730, 80.3137, "+91-512-2556015", null, 1180, 76, "EIBDPK7", true, true, false, 3.9, "Swaroop Nagar, Kanpur, Uttar Pradesh", "स्वरूप नगर, कानपुर, उत्तर प्रदेश"],
  ["fac_aiims_gkp", "aiims-gorakhpur", "IN0910000545", "AIIMS Gorakhpur", "अखिल भारतीय आयुर्विज्ञान संस्थान, गोरखपुर", "AIIMS_TERTIARY", "UP", "Gorakhpur", "Gorakhpur", "273008", 26.7486, 83.4184, "+91-551-2205501", null, 750, 78, "EIBDPK7", true, true, true, 4.4, "Kunraghat, Gorakhpur, Uttar Pradesh", "कूड़ाघाट, गोरखपुर, उत्तर प्रदेश"],
  ["fac_brd_gkp", "brd-medical-college-gorakhpur", "IN0910000590", "BRD Medical College & Nehru Hospital", "बीआरडी मेडिकल कॉलेज एवं नेहरू अस्पताल, गोरखपुर", "GOVERNMENT", "UP", "Gorakhpur", "Gorakhpur", "273013", 26.8143, 83.3958, "+91-551-2501736", null, 950, 86, "EIBDP7", true, true, false, 3.9, "Medical College Road, Gorakhpur", "मेडिकल कॉलेज रोड, गोरखपुर"],

  // West Bengal (WB) — 5 facilities (incl. SSKM)
  ["fac_sskm_kol", "sskm-hospital-kolkata", "IN1910000210", "IPGMER & SSKM Hospital, Kolkata", "आईपीजीएमईआर एवं एस.एस.के.एम. अस्पताल, कोलकाता", "GOVERNMENT", "WB", "Kolkata", "Kolkata", "700020", 22.5410, 88.3430, "+91-33-22235181", "+91-33-22041101", 1775, 120, "EIBDPK7", true, false, true, 4.4, "244 AJC Bose Road, Bhowanipore, Kolkata", "244 ए.जे.सी. बोस रोड, भवानीपुर, कोलकाता"],
  ["fac_mch_kol", "medical-college-kolkata", "IN1910000241", "Calcutta Medical College & Hospital", "कलकत्ता मेडिकल कॉलेज एवं अस्पताल", "GOVERNMENT", "WB", "Kolkata", "Kolkata", "700073", 22.5735, 88.3635, "+91-33-22551621", "+91-33-22123853", 2050, 118, "EIBDPK7", true, false, true, 4.2, "88 College Street, Kolkata", "88 कॉलेज स्ट्रीट, कोलकाता"],
  ["fac_nrs_kol", "nrs-medical-college-kolkata", "IN1910000284", "Nil Ratan Sircar (NRS) Medical College & Hospital", "नील रतन सरकार मेडिकल कॉलेज एवं अस्पताल", "GOVERNMENT", "WB", "Kolkata", "Kolkata", "700014", 22.5641, 88.3688, "+91-33-22860033", null, 1890, 102, "EIBDPK7", true, false, false, 4.1, "138 AJC Bose Road, Sealdah, Kolkata", "138 ए.जे.सी. बोस रोड, सियालदह, कोलकाता"],
  ["fac_nbmch_djl", "north-bengal-medical-college-siliguri", "IN1910000372", "North Bengal Medical College & Hospital", "उत्तर बंगाल मेडिकल कॉलेज एवं अस्पताल, सिलीगुड़ी", "GOVERNMENT", "WB", "Darjeeling", "Siliguri", "734012", 26.6838, 88.3812, "+91-353-2585478", null, 980, 62, "EIBDP7", true, false, false, 3.9, "Sushrutanagar, Siliguri, Darjeeling", "सुश्रुतनगर, सिलीगुड़ी, दार्जिलिंग"],
  ["fac_aiims_kly", "aiims-kalyani", "IN1910000410", "AIIMS Kalyani", "अखिल भारतीय आयुर्विज्ञान संस्थान, कल्याणी", "AIIMS_TERTIARY", "WB", "Nadia", "Kalyani", "741245", 22.9718, 88.5320, "+91-33-29516005", null, 960, 88, "EIBDPK7", true, true, true, 4.5, "NH-34 Connector, Basantapur, Kalyani", "एनएच-34 कनेक्टर, बसंतपुर, कल्याणी"],

  // Andhra Pradesh (AP) — 4
  ["fac_kgh_vsp", "king-george-hospital-visakhapatnam", "IN2810000015", "King George Hospital (KGH), Visakhapatnam", "किंग जॉर्ज अस्पताल, विशाखापत्तनम", "GOVERNMENT", "AP", "Visakhapatnam", "Visakhapatnam", "530002", 17.7107, 83.3061, "+91-891-2564891", "+91-891-2561152", 1235, 86, "EIBDPK7", true, true, true, 4.2, "Maharani Peta, Visakhapatnam", "महारानी पेटा, विशाखापत्तनम"],
  ["fac_aiims_mgl", "aiims-mangalagiri", "IN2810000084", "AIIMS Mangalagiri", "अखिल भारतीय आयुर्विज्ञान संस्थान, मंगलगिरि", "AIIMS_TERTIARY", "AP", "NTR (Vijayawada)", "Mangalagiri", "522503", 16.4307, 80.5681, "+91-8645-280033", null, 960, 84, "EIBDPK7", true, true, true, 4.6, "Near Tadepalli, Vijayawada-Guntur Hwy", "ताडेपल्ली के पास, विजयवाड़ा-गुंटूर मार्ग"],
  ["fac_ggh_vja", "ggh-vijayawada", "IN2810000112", "Government General Hospital, Vijayawada", "राजकीय जनरल अस्पताल, विजयवाड़ा", "GOVERNMENT", "AP", "NTR (Vijayawada)", "Vijayawada", "520008", 16.5175, 80.6698, "+91-866-2451110", null, 1100, 74, "EIBDPK7", true, true, false, 4.0, "Gunadala, Vijayawada", "गुणाडाला, विजयवाड़ा"],
  ["fac_svims_tpt", "svims-tirupati", "IN2810000190", "SVIMS Super Speciality Hospital, Tirupati", "स्विम्स सुपर स्पेशियलिटी अस्पताल, तिरुपति", "TRUST", "AP", "Tirupati", "Tirupati", "517507", 13.6379, 79.4036, "+91-877-2287777", null, 1200, 110, "EIBDK7", true, true, true, 4.5, "Alipiri Road, Tirupati", "अलीपिरी रोड, तिरुपति"],

  // Arunachal Pradesh (AR) — 2
  ["fac_trhms_nhl", "tomo-riba-institute-naharlagun", "IN1210000010", "Tomo Riba Institute of Health & Medical Sciences", "तोमो रिबा स्वास्थ्य एवं चिकित्सा विज्ञान संस्थान", "GOVERNMENT", "AR", "Papum Pare", "Naharlagun", "791110", 27.1056, 93.6946, "+91-360-2350378", null, 500, 32, "EIBDPK7", true, true, false, 4.1, "Old Assembly Complex, Naharlagun", "ओल्ड असेंबली कॉम्प्लेक्स, नाहरलागुन"],
  ["fac_dh_twg", "kds-district-hospital-tawang", "IN1210000044", "KDS District Hospital, Tawang", "केडीएस ज़िला अस्पताल, तवांग", "GOVERNMENT", "AR", "Tawang", "Tawang", "790104", 27.5861, 91.8594, "+91-3794-222233", null, 120, 8, "EIDP7", true, true, false, 3.9, "Old Market Road, Tawang", "ओल्ड मार्केट रोड, तवांग"],

  // Assam (AS) — 4
  ["fac_gmch_ghy", "gmch-guwahati", "IN1810000077", "Gauhati Medical College & Hospital (GMCH)", "गुवाहाटी मेडिकल कॉलेज और अस्पताल", "GOVERNMENT", "AS", "Kamrup Metro", "Guwahati", "781032", 26.1550, 91.7700, "+91-361-2529457", "+91-361-2529561", 1900, 118, "EIBDPK7", true, true, true, 4.3, "Bhangagarh, Guwahati, Assam", "भंगागढ़, गुवाहाटी, असम"],
  ["fac_aiims_ghy", "aiims-guwahati", "IN1810000102", "AIIMS Guwahati", "अखिल भारतीय आयुर्विज्ञान संस्थान, गुवाहाटी", "AIIMS_TERTIARY", "AS", "Kamrup Metro", "Guwahati", "781101", 26.2248, 91.6820, "+91-361-2912014", null, 750, 72, "EIBDPK7", true, true, true, 4.6, "Changsari, North Guwahati", "चंगसारी, उत्तर गुवाहाटी"],
  ["fac_amch_dbr", "assam-medical-college-dibrugarh", "IN1810000148", "Assam Medical College & Hospital, Dibrugarh", "असम मेडिकल कॉलेज एवं अस्पताल, डिब्रूगढ़", "GOVERNMENT", "AS", "Dibrugarh", "Dibrugarh", "786002", 27.4883, 94.9469, "+91-373-2300080", null, 1250, 70, "EIBDPK7", true, true, false, 4.1, "Barbari, Dibrugarh, Assam", "बारबरी, डिब्रूगढ़, असम"],
  ["fac_smch_cc", "silchar-medical-college-hospital", "IN1810000201", "Silchar Medical College & Hospital", "सिलचर मेडिकल कॉलेज एवं अस्पताल", "GOVERNMENT", "AS", "Cachar", "Silchar", "788014", 24.7775, 92.7484, "+91-3842-229110", null, 900, 48, "EIBDP7", true, true, false, 3.9, "Ghungoor, Silchar, Cachar", "घुंगूर, सिलचर, कछार"],

  // Chhattisgarh (CG) — 3
  ["fac_aiims_rpr", "aiims-raipur", "IN2210000018", "AIIMS Raipur", "अखिल भारतीय आयुर्विज्ञान संस्थान, रायपुर", "AIIMS_TERTIARY", "CG", "Raipur", "Raipur", "492099", 21.2566, 81.5792, "+91-771-2573777", "+91-771-2572999", 960, 102, "EIBDPK7", true, true, true, 4.6, "GE Road, Tatibandh, Raipur", "जीई रोड, टाटीबंध, रायपुर"],
  ["fac_mekahara_rpr", "dr-br-ambedkar-memorial-hospital-raipur", "IN2210000049", "Dr. B.R. Ambedkar Memorial Hospital, Raipur", "डॉ. बी.आर. आंबेडकर मेमोरियल अस्पताल, रायपुर", "GOVERNMENT", "CG", "Raipur", "Raipur", "492001", 21.2519, 81.6380, "+91-771-2890112", null, 1272, 74, "EIBDPK7", true, true, false, 4.0, "Jail Road, Raipur, Chhattisgarh", "जेल रोड, रायपुर, छत्तीसगढ़"],
  ["fac_cims_bsp", "cims-bilaspur", "IN2210000105", "CIMS Hospital, Bilaspur", "सिम्स अस्पताल, बिलासपुर", "GOVERNMENT", "CG", "Bilaspur", "Bilaspur", "495001", 22.0837, 82.1422, "+91-7752-230030", null, 680, 42, "EIBDP7", true, true, false, 3.8, "Sardar Vallabhbhai Patel Hospital Rd, Bilaspur", "सरदार वल्लभभाई पटेल अस्पताल रोड, बिलासपुर"],

  // Goa (GA) — 2
  ["fac_gmc_goa", "goa-medical-college-bambolim", "IN3010000011", "Goa Medical College & Hospital, Bambolim", "गोवा मेडिकल कॉलेज एवं अस्पताल, बंबोलिम", "GOVERNMENT", "GA", "North Goa", "Bambolim", "403202", 15.4628, 73.8586, "+91-832-2458727", "+91-832-2458700", 1250, 96, "EIBDPK7", true, true, true, 4.3, "NH-66, Bambolim, North Goa", "एनएच-66, बंबोलिम, उत्तर गोवा"],
  ["fac_sgdh_mrg", "south-goa-district-hospital-margao", "IN3010000038", "South Goa District Hospital, Margao", "दक्षिण गोवा ज़िला अस्पताल, मडगांव", "GOVERNMENT", "GA", "South Goa", "Margao", "403601", 15.2768, 73.9631, "+91-832-2727021", null, 500, 38, "EIBDPK7", true, true, true, 4.2, "Old Hospicio Campus, Margao", "ओल्ड हॉस्पिसियो परिसर, मडगांव"],

  // Gujarat (GJ) — 5
  ["fac_civil_ahm", "civil-hospital-ahmedabad", "IN2410000044", "Civil Hospital Ahmedabad (BJMC)", "सिविल अस्पताल, अहमदाबाद", "GOVERNMENT", "GJ", "Ahmedabad", "Ahmedabad", "380016", 23.0530, 72.6020, "+91-79-22683721", "+91-79-22680074", 2000, 150, "EIBDPK7", true, true, true, 4.4, "Asarwa, Haripura, Ahmedabad", "असारवा, हरिपुरा, अहमदाबाद"],
  ["fac_unmehta_ahm", "un-mehta-cardiology-ahmedabad", "IN2410000068", "U.N. Mehta Institute of Cardiology", "यू.एन. मेहता हृदय रोग संस्थान, अहमदाबाद", "TRUST", "GJ", "Ahmedabad", "Ahmedabad", "380016", 23.0512, 72.6048, "+91-79-22684200", "+91-79-22684220", 1251, 210, "EIBK7", true, true, true, 4.7, "Civil Hospital Campus, Asarwa, Ahmedabad", "सिविल अस्पताल परिसर, असारवा, अहमदाबाद"],
  ["fac_nch_srt", "new-civil-hospital-surat", "IN2410000120", "New Civil Hospital, Surat", "न्यू सिविल अस्पताल, सूरत", "GOVERNMENT", "GJ", "Surat", "Surat", "395001", 21.1818, 72.8213, "+91-261-2244456", null, 1150, 82, "EIBDPK7", true, true, true, 4.1, "Majura Gate, Ring Road, Surat", "मजूरा गेट, रिंग रोड, सूरत"],
  ["fac_aiims_rjt", "aiims-rajkot", "IN2410000188", "AIIMS Rajkot", "अखिल भारतीय आयुर्विज्ञान संस्थान, राजकोट", "AIIMS_TERTIARY", "GJ", "Rajkot", "Rajkot", "360006", 22.3452, 70.7285, "+91-281-2992020", null, 750, 70, "EIBDPK7", true, true, true, 4.5, "Khandheri, Jamnagar Road, Rajkot", "खंडेरी, जामनगर रोड, राजकोट"],
  ["fac_ssg_brd", "ssg-hospital-vadodara", "IN2410000240", "Sir Sayajirao General (SSG) Hospital", "सर सयाजीराव जनरल अस्पताल, वडोदरा", "GOVERNMENT", "GJ", "Vadodara", "Vadodara", "390001", 22.3037, 73.1912, "+91-265-2424848", null, 1513, 94, "EIBDPK7", true, true, false, 4.1, "Jail Road, Raopura, Vadodara", "जेल रोड, रावपुरा, वडोदरा"],

  // Haryana (HR) — 4
  ["fac_pgims_rtk", "pgims-rohtak", "IN0610000022", "Pt. B.D. Sharma PGIMS, Rohtak", "पंडित बी.डी. शर्मा पीजीआईएमएस, रोहतक", "GOVERNMENT", "HR", "Rohtak", "Rohtak", "124001", 28.8842, 76.6095, "+91-1262-281307", "+91-1262-282099", 2100, 140, "EIBDPK7", true, true, true, 4.3, "Medical Mor, Delhi Road, Rohtak", "मेडिकल मोड़, दिल्ली रोड, रोहतक"],
  ["fac_fortis_ggn", "fortis-memorial-gurugram", "IN0610000095", "Fortis Memorial Research Institute, Gurugram", "फोर्टिस मेमोरियल रिसर्च इंस्टीट्यूट, गुरुग्राम", "PRIVATE", "HR", "Gurugram", "Gurugram", "122002", 28.4586, 77.0725, "+91-124-4962200", "+91-124-4921021", 310, 105, "EIBDPK7", true, false, true, 4.5, "Sector 44, Opposite HUDA City Centre, Gurugram", "सेक्टर 44, हुडा सिटी सेंटर के सामने, गुरुग्राम"],
  ["fac_medanta_ggn", "medanta-the-medicity-gurugram", "IN0610000104", "Medanta — The Medicity, Gurugram", "मेदांता — द मेडिसिटी, गुरुग्राम", "PRIVATE", "HR", "Gurugram", "Gurugram", "122001", 28.4395, 77.0405, "+91-124-4141414", "+91-124-4834566", 1250, 270, "EIBDPK7", true, false, true, 4.7, "CH Baktawar Singh Road, Sector 38, Gurugram", "सेक्टर 38, गुरुग्राम"],
  ["fac_esic_fbd", "esic-medical-college-faridabad", "IN0610000160", "ESIC Medical College & Hospital, Faridabad", "ईएसआईसी मेडिकल कॉलेज एवं अस्पताल, फरीदाबाद", "GOVERNMENT", "HR", "Faridabad", "Faridabad", "121001", 28.3976, 77.2981, "+91-129-2413011", null, 650, 56, "EIBDPK7", true, true, true, 4.2, "NH-3, NIT Faridabad, Haryana", "एनएच-3, एनआईटी फरीदाबाद, हरियाणा"],

  // Himachal Pradesh (HP) — 3
  ["fac_igmc_sml", "igmc-shimla", "IN0210000015", "Indira Gandhi Medical College (IGMC), Shimla", "इंदिरा गांधी मेडिकल कॉलेज, शिमला", "GOVERNMENT", "HP", "Shimla", "Shimla", "171001", 31.1066, 77.1818, "+91-177-2804251", "+91-177-2654713", 950, 68, "EIBDPK7", true, true, true, 4.2, "Lakkar Bazaar, Snowdon, Shimla", "लक्कड़ बाज़ार, स्नोडन, शिमला"],
  ["fac_rpgmc_kng", "rpgmc-tanda-kangra", "IN0210000052", "Dr. Rajendra Prasad GMC, Tanda", "डॉ. राजेंद्र प्रसाद राजकीय मेडिकल कॉलेज, टांडा", "GOVERNMENT", "HP", "Kangra", "Kangra", "176001", 32.0992, 76.2980, "+91-1892-267115", null, 740, 48, "EIBDP7", true, true, false, 4.1, "Tanda, Kangra, Himachal Pradesh", "टांडा, कांगड़ा, हिमाचल प्रदेश"],
  ["fac_knh_sml", "kamla-nehru-hospital-shimla", "IN0210000078", "Kamla Nehru Hospital for Mother & Child", "कमला नेहरू मातृ एवं शिशु अस्पताल, शिमला", "GOVERNMENT", "HP", "Shimla", "Shimla", "171001", 31.0999, 77.1765, "+91-177-2625059", null, 320, 26, "EDP7", true, true, false, 4.0, "Chhota Shimla, Shimla", "छोटा शिमला, शिमला"],

  // Jharkhand (JH) — 4
  ["fac_rims_rnc", "rims-ranchi", "IN2010000018", "Rajendra Institute of Medical Sciences (RIMS)", "राजेंद्र आयुर्विज्ञान संस्थान (रिम्स), रांची", "GOVERNMENT", "JH", "Ranchi", "Ranchi", "834009", 23.3905, 85.3490, "+91-651-2541533", "+91-651-2541011", 1500, 110, "EIBDPK7", true, true, true, 4.2, "Bariatu, Ranchi, Jharkhand", "बरियातू, रांची, झारखंड"],
  ["fac_aiims_dgh", "aiims-deoghar", "IN2010000060", "AIIMS Deoghar", "अखिल भारतीय आयुर्विज्ञान संस्थान, देवघर", "AIIMS_TERTIARY", "JH", "Deoghar", "Deoghar", "814152", 24.4775, 86.7165, "+91-6432-291090", null, 750, 68, "EIBDPK7", true, true, true, 4.5, "Devipur, Deoghar, Jharkhand", "देवीपुर, देवघर, झारखंड"],
  ["fac_snmmch_dhn", "snmmch-dhanbad", "IN2010000115", "Shahid Nirmal Mahto Medical College & Hospital", "शहीद निर्मल महतो मेडिकल कॉलेज एवं अस्पताल, धनबाद", "GOVERNMENT", "JH", "Dhanbad", "Dhanbad", "826005", 23.8295, 86.4491, "+91-326-2230031", null, 600, 38, "EIBDP7", true, true, false, 3.8, "Saraidhela, Dhanbad, Jharkhand", "सरायढेला, धनबाद, झारखंड"],
  ["fac_sadar_rnc", "sadar-hospital-ranchi", "IN2010000142", "Ranchi Sadar Hospital", "रांची सदर अस्पताल", "GOVERNMENT", "JH", "Ranchi", "Ranchi", "834001", 23.3728, 85.3315, "+91-651-2206784", null, 500, 36, "EIBDPK7", true, true, true, 4.0, "Purulia Road, Ranchi", "पुरुलिया रोड, रांची"],

  // Kerala (KL) — 4
  ["fac_mch_tvm", "gmc-thiruvananthapuram", "IN3210000012", "Government Medical College, Thiruvananthapuram", "राजकीय मेडिकल कॉलेज, तिरुवनंतपुरम", "GOVERNMENT", "KL", "Thiruvananthapuram", "Thiruvananthapuram", "695011", 8.5236, 76.9288, "+91-471-2528300", "+91-471-2443870", 3250, 210, "EIBDPK7", true, true, true, 4.5, "Ulloor — Akkulam Road, Chalakkuzhi, TVM", "उल्लूर — अक्कुलम रोड, तिरुवनंतपुरम"],
  ["fac_sctimst_tvm", "sctimst-thiruvananthapuram", "IN3210000040", "Sree Chitra Tirunal Institute (SCTIMST)", "श्री चित्रा तिरुनल चिकित्सा विज्ञान संस्थान", "AIIMS_TERTIARY", "KL", "Thiruvananthapuram", "Thiruvananthapuram", "695011", 8.5214, 76.9271, "+91-471-2443152", null, 253, 56, "EIB7", true, true, true, 4.8, "Medical College Campus, Thiruvananthapuram", "मेडिकल कॉलेज परिसर, तिरुवनंतपुरम"],
  ["fac_gh_ekm", "general-hospital-ernakulam", "IN3210000105", "General Hospital, Ernakulam", "जनरल अस्पताल, एर्नाकुलम", "GOVERNMENT", "KL", "Ernakulam", "Kochi", "682011", 9.9746, 76.2804, "+91-484-2361251", null, 783, 62, "EIBDPK7", true, true, true, 4.4, "Hospital Road, Marine Drive, Kochi", "अस्पताल रोड, मरीन ड्राइव, कोच्चि"],
  ["fac_mch_kkd", "gmc-kozhikode", "IN3210000180", "Government Medical College, Kozhikode", "राजकीय मेडिकल कॉलेज, कोझिकोड", "GOVERNMENT", "KL", "Kozhikode", "Kozhikode", "673008", 11.2722, 75.8371, "+91-495-2350216", null, 3025, 190, "EIBDPK7", true, true, true, 4.5, "Medical College Junction, Kozhikode", "मेडिकल कॉलेज जंक्शन, कोझिकोड"],

  // Madhya Pradesh (MP) — 4
  ["fac_aiims_bpl", "aiims-bhopal", "IN2310000014", "AIIMS Bhopal", "अखिल भारतीय आयुर्विज्ञान संस्थान, भोपाल", "AIIMS_TERTIARY", "MP", "Bhopal", "Bhopal", "462020", 23.2072, 77.4600, "+91-755-2982607", "+91-755-2672355", 960, 110, "EIBDPK7", true, true, true, 4.6, "Saket Nagar, AIIMS Road, Bhopal", "साकेत नगर, एम्स रोड, भोपाल"],
  ["fac_hamidia_bpl", "hamidia-hospital-bhopal", "IN2310000048", "Hamidia Hospital (GMC), Bhopal", "हमीदिया अस्पताल, भोपाल", "GOVERNMENT", "MP", "Bhopal", "Bhopal", "462001", 23.2584, 77.3905, "+91-755-4050123", null, 1800, 116, "EIBDPK7", true, true, false, 4.0, "Royal Market, Sultania Rd, Bhopal", "रॉयल मार्केट, सुल्तानिया रोड, भोपाल"],
  ["fac_myh_idr", "my-hospital-indore", "IN2310000110", "Maharaja Yeshwantrao (MY) Hospital, Indore", "महाराजा यशवंतराव (एमवाय) अस्पताल, इंदौर", "GOVERNMENT", "MP", "Indore", "Indore", "452001", 22.7126, 75.8824, "+91-731-2527301", null, 1450, 96, "EIBDPK7", true, true, true, 4.1, "CRP Line, Indore, Madhya Pradesh", "सीआरपी लाइन, इंदौर, मध्य प्रदेश"],
  ["fac_nscb_jbp", "nscb-medical-college-jabalpur", "IN2310000192", "NSCB Medical College & Hospital, Jabalpur", "नेताजी सुभाष चंद्र बोस मेडिकल कॉलेज, जबलपुर", "GOVERNMENT", "MP", "Jabalpur", "Jabalpur", "482003", 23.1499, 79.8832, "+91-761-2370951", null, 1080, 68, "EIBDPK7", true, true, false, 4.0, "Nagpur Road, Garha, Jabalpur", "नागपुर रोड, गढ़ा, जबलपुर"],

  // Manipur (MN) — 2
  ["fac_rims_imp", "rims-imphal", "IN1410000011", "Regional Institute of Medical Sciences (RIMS), Imphal", "क्षेत्रीय आयुर्विज्ञान संस्थान (रिम्स), इंफाल", "AIIMS_TERTIARY", "MN", "Imphal West", "Imphal", "795004", 24.8124, 93.9228, "+91-385-2414720", "+91-385-2414629", 1074, 72, "EIBDPK7", true, true, true, 4.3, "Lamphelpat, Imphal West, Manipur", "लम्फेलपाट, इंफाल पश्चिम, मणिपुर"],
  ["fac_jnims_imp", "jnims-imphal", "IN1410000034", "Jawaharlal Nehru Institute of Medical Sciences", "जवाहरलाल नेहरू आयुर्विज्ञान संस्थान, इंफाल", "GOVERNMENT", "MN", "Imphal West", "Imphal", "795005", 24.8058, 93.9612, "+91-385-2443130", null, 600, 38, "EIBDP7", true, true, false, 4.0, "Porompat, Imphal", "पोरोम्पाट, इंफाल"],

  // Meghalaya (ML) — 2
  ["fac_neigrihms_shl", "neigrihms-shillong", "IN1710000010", "NEIGRIHMS Shillong", "नेइग्रिम्स शिलांग", "AIIMS_TERTIARY", "ML", "East Khasi Hills", "Shillong", "793018", 25.5889, 91.9371, "+91-364-2538013", "+91-364-2538025", 620, 60, "EIBDPK7", true, true, true, 4.6, "Mawdiangdiang, Shillong, Meghalaya", "मावडियांगडियांग, शिलांग, मेघालय"],
  ["fac_civil_shl", "civil-hospital-shillong", "IN1710000028", "Shillong Civil Hospital", "शिलांग सिविल अस्पताल", "GOVERNMENT", "ML", "East Khasi Hills", "Shillong", "793001", 25.5681, 91.8832, "+91-364-2224100", null, 500, 32, "EIBDP7", true, true, false, 4.0, "Laitumkhrah Road, Shillong", "लैतुमख्रा रोड, शिलांग"],

  // Mizoram (MZ) — 2
  ["fac_ch_azl", "civil-hospital-aizawl", "IN1510000010", "Civil Hospital Aizawl", "सिविल अस्पताल, आइज़ोल", "GOVERNMENT", "MZ", "Aizawl", "Aizawl", "796001", 23.7296, 92.7192, "+91-389-2322318", "+91-389-2326133", 450, 28, "EIBDPK7", true, true, false, 4.1, "Dawrpui, Aizawl, Mizoram", "दावरपुई, आइज़ोल, मिज़ोरम"],
  ["fac_zmc_azl", "zmc-falkawn-aizawl", "IN1510000022", "Zoram Medical College Hospital, Falkawn", "ज़ोरम मेडिकल कॉलेज अस्पताल, फालकॉन", "GOVERNMENT", "MZ", "Aizawl", "Aizawl", "796005", 23.6334, 92.7289, "+91-389-2910031", null, 300, 24, "EIBDP7", true, true, false, 4.2, "Falkawn, Aizawl", "फालकॉन, आइज़ोल"],

  // Nagaland (NL) — 2
  ["fac_nhak_khm", "naga-hospital-authority-kohima", "IN1310000010", "Naga Hospital Authority, Kohima", "नागा अस्पताल प्राधिकरण, कोहिमा", "GOVERNMENT", "NL", "Kohima", "Kohima", "797001", 25.6675, 94.1045, "+91-370-2242516", "+91-370-2242515", 325, 24, "EIBDPK7", true, true, false, 4.0, "Hospital Road, Kohima, Nagaland", "अस्पताल रोड, कोहिमा, नागालैंड"],
  ["fac_nim_khm", "nimsrc-kohima", "IN1310000024", "Nagaland Institute of Medical Sciences", "नागालैंड आयुर्विज्ञान संस्थान, कोहिमा", "GOVERNMENT", "NL", "Kohima", "Kohima", "797001", 25.7024, 94.1180, "+91-370-2950055", null, 280, 18, "EIBD7", true, true, false, 4.1, "Phriebagei, Kohima", "फ्रिबागेई, कोहिमा"],

  // Odisha (OD) — 4
  ["fac_aiims_bbs", "aiims-bhubaneswar", "IN2110000015", "AIIMS Bhubaneswar", "अखिल भारतीय आयुर्विज्ञान संस्थान, भुवनेश्वर", "AIIMS_TERTIARY", "OD", "Khordha", "Bhubaneswar", "751019", 20.2314, 85.7749, "+91-674-2476789", "+91-674-2476461", 960, 112, "EIBDPK7", true, true, true, 4.7, "Sijua, Patrapada, Bhubaneswar", "सिजुआ, पात्रपाड़ा, भुवनेश्वर"],
  ["fac_ch_bbs", "capital-hospital-bhubaneswar", "IN2110000041", "Capital Hospital, Bhubaneswar", "कैपिटल अस्पताल, भुवनेश्वर", "GOVERNMENT", "OD", "Khordha", "Bhubaneswar", "751001", 20.2588, 85.8256, "+91-674-2391983", null, 750, 48, "EIBDPK7", true, true, true, 4.1, "Unit-6, Bhubaneswar, Odisha", "यूनिट-6, भुवनेश्वर, ओडिशा"],
  ["fac_scb_ctc", "scb-medical-college-cuttack", "IN2110000088", "SCB Medical College & Hospital, Cuttack", "एससीबी मेडिकल कॉलेज एवं अस्पताल, कटक", "GOVERNMENT", "OD", "Cuttack", "Cuttack", "753007", 20.4718, 85.8899, "+91-671-2414359", "+91-671-2414080", 2212, 148, "EIBDPK7", true, true, true, 4.3, "Mangalabag, Cuttack, Odisha", "मंगलाबाग, कटक, ओडिशा"],
  ["fac_svpgip_ctc", "svpgip-sishu-bhawan-cuttack", "IN2110000109", "SVPGIP (Sishu Bhawan), Cuttack", "शिशु भवन, कटक", "GOVERNMENT", "OD", "Cuttack", "Cuttack", "753002", 20.4612, 85.8725, "+91-671-2305104", null, 456, 52, "EIP7", true, true, false, 4.2, "Chandnichowk, Cuttack", "चांदनी चौक, कटक"],

  // Punjab (PB) — 4
  ["fac_aiims_bti", "aiims-bathinda", "IN0310000014", "AIIMS Bathinda", "अखिल भारतीय आयुर्विज्ञान संस्थान, बठिंडा", "AIIMS_TERTIARY", "PB", "Bathinda", "Bathinda", "151001", 30.1636, 74.9389, "+91-164-2867665", null, 750, 74, "EIBDPK7", true, true, true, 4.6, "Mandi Dabwali Road, Bathinda", "मंडी डबवाली रोड, बठिंडा"],
  ["fac_cmc_ldh", "cmc-ludhiana", "IN0310000049", "Christian Medical College & Hospital, Ludhiana", "क्रिश्चियन मेडिकल कॉलेज एवं अस्पताल, लुधियाना", "TRUST", "PB", "Ludhiana", "Ludhiana", "141008", 30.9108, 75.8620, "+91-161-2115000", "+91-161-2610016", 750, 88, "EIBDPK7", true, true, true, 4.5, "Brown Road, Ludhiana, Punjab", "ब्राउन रोड, लुधियाना, पंजाब"],
  ["fac_dmch_ldh", "dmch-ludhiana", "IN0310000066", "Dayanand Medical College & Hospital (DMCH)", "दयानंद मेडिकल कॉलेज एवं अस्पताल, लुधियाना", "TRUST", "PB", "Ludhiana", "Ludhiana", "141001", 30.9145, 75.8258, "+91-161-4687700", "+91-161-4687600", 1326, 152, "EIBDPK7", true, false, true, 4.6, "Tagore Nagar, Civil Lines, Ludhiana", "टैगोर नगर, सिविल लाइंस, लुधियाना"],
  ["fac_gndh_asr", "guru-nanak-dev-hospital-amritsar", "IN0310000118", "Guru Nanak Dev Hospital, Amritsar", "गुरु नानक देव अस्पताल, अमृतसर", "GOVERNMENT", "PB", "Amritsar", "Amritsar", "143001", 31.6534, 74.8842, "+91-183-2426918", null, 1100, 68, "EIBDPK7", true, true, false, 4.0, "Majitha Road, Amritsar, Punjab", "मजीठा रोड, अमृतसर, पंजाब"],

  // Rajasthan (RJ) — 4
  ["fac_sms_jpr", "sms-hospital-jaipur", "IN0810000112", "Sawai Man Singh (SMS) Hospital, Jaipur", "सवाई मान सिंह (एस.एम.एस.) अस्पताल, जयपुर", "GOVERNMENT", "RJ", "Jaipur", "Jaipur", "302004", 26.9060, 75.8060, "+91-141-2518222", "+91-141-2560291", 2200, 172, "EIBDPK7", true, true, true, 4.4, "Jawahar Lal Nehru Marg, Jaipur", "जवाहर लाल नेहरू मार्ग, जयपुर"],
  ["fac_aiims_jdh", "aiims-jodhpur", "IN0810000178", "AIIMS Jodhpur", "अखिल भारतीय आयुर्विज्ञान संस्थान, जोधपुर", "AIIMS_TERTIARY", "RJ", "Jodhpur", "Jodhpur", "342005", 26.2407, 73.0049, "+91-291-2740741", "+91-291-2740742", 960, 118, "EIBDPK7", true, true, true, 4.7, "Basni Industrial Area, Phase-II, Jodhpur", "बासनी औद्योगिक क्षेत्र, जोधपुर"],
  ["fac_mdmh_jdh", "mdm-hospital-jodhpur", "IN0810000201", "Mathura Das Mathur (MDM) Hospital", "मथुरा दास माथुर अस्पताल, जोधपुर", "GOVERNMENT", "RJ", "Jodhpur", "Jodhpur", "342003", 26.2712, 73.0091, "+91-291-2438655", null, 1100, 78, "EIBDPK7", true, true, false, 4.1, "Shastri Nagar, Jodhpur", "शास्त्री नगर, जोधपुर"],
  ["fac_mbgh_udr", "mb-govt-hospital-udaipur", "IN0810000264", "Maharana Bhupal Govt. Hospital, Udaipur", "महाराणा भूपाल राजकीय अस्पताल, उदयपुर", "GOVERNMENT", "RJ", "Udaipur", "Udaipur", "313001", 24.5888, 73.6945, "+91-294-2528811", null, 1450, 84, "EIBDPK7", true, true, true, 4.2, "Court Chouraha, Udaipur", "कोर्ट चौराहा, उदयपुर"],

  // Sikkim (SK) — 2
  ["fac_stnm_gtk", "stnm-hospital-gangtok", "IN1110000010", "STNM Hospital, Sochakgang, Gangtok", "एसटीएनएम अस्पताल, गंगटोक", "GOVERNMENT", "SK", "Gangtok", "Gangtok", "737101", 27.3422, 88.6130, "+91-3592-202944", "+91-3592-202945", 1000, 56, "EIBDPK7", true, true, true, 4.4, "Sochakgang, Gangtok, Sikkim", "सोचाकगांग, गंगटोक, सिक्किम"],
  ["fac_crmh_gtk", "central-referral-hospital-manipal-gangtok", "IN1110000026", "Central Referral Hospital (SMIMS)", "सेंट्रल रेफरल अस्पताल, ताडोंग, गंगटोक", "TRUST", "SK", "Gangtok", "Gangtok", "737102", 27.3176, 88.6001, "+91-3592-270535", null, 500, 42, "EIBDPK7", true, true, false, 4.2, "5th Mile, Tadong, Gangtok", "5th माइल, ताडोंग, गंगटोक"],

  // Telangana (TS) — 4
  ["fac_osmania_hyd", "osmania-general-hospital-hyderabad", "IN3610000018", "Osmania General Hospital, Hyderabad", "उस्मानिया जनरल अस्पताल, हैदराबाद", "GOVERNMENT", "TS", "Hyderabad", "Hyderabad", "500012", 17.3752, 78.4744, "+91-40-24600146", "+91-40-24600147", 1168, 86, "EIBDK7", true, true, false, 4.0, "Afzal Gunj, Begum Bazar, Hyderabad", "अफज़ल गंज, हैदराबाद"],
  ["fac_nims_hyd", "nims-hyderabad", "IN3610000049", "Nizam's Institute of Medical Sciences (NIMS)", "निज़ाम आयुर्विज्ञान संस्थान (निम्स), हैदराबाद", "GOVERNMENT", "TS", "Hyderabad", "Hyderabad", "500082", 17.4222, 78.4521, "+91-40-23489000", "+91-40-23489244", 1500, 145, "EIBK7", true, true, true, 4.5, "Punjagutta, Hyderabad, Telangana", "पंजगुट्टा, हैदराबाद, तेलंगाना"],
  ["fac_gandhi_hyd", "gandhi-hospital-secunderabad", "IN3610000072", "Gandhi Hospital, Secunderabad", "गांधी अस्पताल, सिकंदराबाद", "GOVERNMENT", "TS", "Hyderabad", "Secunderabad", "500003", 17.4241, 78.5042, "+91-40-27505566", null, 1200, 110, "EIBDPK7", true, true, true, 4.2, "Musheerabad, Secunderabad", "मुशीराबाद, सिकंदराबाद"],
  ["fac_mgm_wgl", "mgm-hospital-warangal", "IN3610000134", "MGM Hospital, Warangal", "एमजीएम अस्पताल, वारंगल", "GOVERNMENT", "TS", "Warangal", "Warangal", "506007", 17.9892, 79.5968, "+91-870-2446211", null, 1000, 62, "EIBDPK7", true, true, false, 3.9, "Hunter Road, Warangal", "हंटर रोड, वारंगल"],

  // Tripura (TR) — 2
  ["fac_agmc_agt", "agmc-gb-pant-hospital-agartala", "IN1610000011", "AGMC & G.B. Pant Hospital, Agartala", "एजीएमसी एवं जी.बी. पंत अस्पताल, अगरतला", "GOVERNMENT", "TR", "West Tripura", "Agartala", "799006", 23.8617, 91.2921, "+91-381-2353701", "+91-381-2353100", 1100, 74, "EIBDPK7", true, true, true, 4.2, "Kunjaban, Agartala, Tripura", "कुंजबन, अगरतला, त्रिपुरा"],
  ["fac_igm_agt", "igm-hospital-agartala", "IN1610000028", "Indira Gandhi Memorial (IGM) Hospital", "इंदिरा गांधी मेमोरियल अस्पताल, अगरतला", "GOVERNMENT", "TR", "West Tripura", "Agartala", "799001", 23.8318, 91.2814, "+91-381-2326130", null, 500, 26, "EIBDP7", true, true, false, 3.9, "Hospital Road, Agartala", "अस्पताल रोड, अगरतला"],

  // Uttarakhand (UK) — 3
  ["fac_aiims_rsk", "aiims-rishikesh", "IN0510000015", "AIIMS Rishikesh", "अखिल भारतीय आयुर्विज्ञान संस्थान, ऋषिकेश", "AIIMS_TERTIARY", "UK", "Rishikesh / Dehradun", "Rishikesh", "249203", 30.0769, 78.2861, "+91-135-2462927", "+91-135-2462928", 960, 128, "EIBDPK7", true, true, true, 4.7, "Virbhadra Road, Rishikesh, Uttarakhand", "वीरभद्र रोड, ऋषिकेश, उत्तराखंड"],
  ["fac_doon_ddn", "doon-medical-college-dehradun", "IN0510000044", "Doon Medical College Hospital, Dehradun", "दून मेडिकल कॉलेज अस्पताल, देहरादून", "GOVERNMENT", "UK", "Dehradun", "Dehradun", "248001", 30.3198, 78.0408, "+91-135-2659355", null, 900, 62, "EIBDPK7", true, true, true, 4.1, "Dehrakhas, Patel Nagar, Dehradun", "पटेल नगर, देहरादून"],
  ["fac_max_ddn", "max-hospital-dehradun", "IN0510000081", "Max Super Speciality Hospital, Dehradun", "मैक्स सुपर स्पेशियलिटी अस्पताल, देहरादून", "PRIVATE", "UK", "Dehradun", "Dehradun", "248009", 30.3712, 78.0750, "+91-135-7193000", null, 200, 48, "EIBK7", true, false, true, 4.4, "Mussoorie Diversion Road, Malsi, Dehradun", "मसूरी डायवर्जन रोड, देहरादून"],

  // --- 8 UNION TERRITORIES ---

  // Andaman and Nicobar Islands (AN) — 3
  ["fac_gbpant_ixz", "gb-pant-hospital-port-blair", "IN3510000002", "G.B. Pant Hospital, Port Blair", "जी.बी. पंत अस्पताल, पोर्ट ब्लेयर", "GOVERNMENT", "AN", "South Andaman", "Port Blair", "744104", 11.6745, 92.7485, "+91-3192-232102", "+91-3192-233665", 450, 32, "EIBDPK7", true, true, true, 4.3, "Atlanta Point, Port Blair, South Andaman", "अटलांटा पॉइंट, पोर्ट ब्लेयर, दक्षिण अंडमान"],
  ["fac_bjr_cnic", "bjr-hospital-car-nicobar", "IN3510000008", "B.J.R. District Hospital, Car Nicobar", "बी.जे.आर. ज़िला अस्पताल, कार निकोबार", "GOVERNMENT", "AN", "Nicobar", "Car Nicobar", "744301", 9.1620, 92.7830, "+91-3193-265224", null, 110, 6, "EIBDP7", true, true, false, 4.0, "Perka, Car Nicobar, Nicobar Islands", "परका, कार निकोबार, निकोबार द्वीप"],
  ["fac_chc_dgp", "chc-diglipur-north-andaman", "IN3510000014", "CHC Diglipur, North Andaman", "सामुदायिक स्वास्थ्य केंद्र, दिगलीपुर", "COMMUNITY_HEALTH_CENTER", "AN", "South Andaman", "Diglipur", "744202", 13.2490, 92.9760, "+91-3192-272223", null, 60, 4, "EDP7", true, true, false, 3.9, "Subhashgram, Diglipur", "सुभाषग्राम, दिगलीपुर"],

  // Chandigarh (CH) — 3
  ["fac_pgimer_chd", "pgimer-chandigarh", "IN0410000005", "PGIMER Chandigarh", "पीजीआईएमईआर चंडीगढ़", "AIIMS_TERTIARY", "CH", "Chandigarh", "Chandigarh", "160012", 30.7649, 76.7750, "+91-172-2747585", "+91-172-2756565", 2200, 240, "EIBDPK7", true, true, true, 4.8, "Madhya Marg, Sector 12, Chandigarh", "मध्य मार्ग, सेक्टर 12, चंडीगढ़"],
  ["fac_gmch32_chd", "gmch-32-chandigarh", "IN0410000019", "GMCH Sector 32, Chandigarh", "जीएमसीएच सेक्टर 32, चंडीगढ़", "GOVERNMENT", "CH", "Chandigarh", "Chandigarh", "160030", 30.7076, 76.7766, "+91-172-2665253", null, 850, 74, "EIBDPK7", true, true, true, 4.4, "Sector 32, Chandigarh", "सेक्टर 32, चंडीगढ़"],
  ["fac_gmsh16_chd", "gmsh-16-chandigarh", "IN0410000031", "Government Multi Speciality Hospital, Sec 16", "राजकीय मल्टी स्पेशियलिटी अस्पताल, सेक्टर 16", "GOVERNMENT", "CH", "Chandigarh", "Chandigarh", "160016", 30.7460, 76.7720, "+91-172-2782457", null, 500, 38, "EIBDPK7", true, true, true, 4.2, "Sector 16, Chandigarh", "सेक्टर 16, चंडीगढ़"],

  // Dadra & Nagar Haveli and Daman & Diu (DN) — 2
  ["fac_svbch_slv", "shri-vinoba-bhave-civil-silvassa", "IN2610000004", "Shri Vinoba Bhave Civil Hospital, Silvassa", "श्री विनोबा भावे सिविल अस्पताल, सिलवासा", "GOVERNMENT", "DN", "Dadra and Nagar Haveli", "Silvassa", "396230", 20.2752, 73.0128, "+91-260-2642940", "+91-260-2642961", 650, 48, "EIBDPK7", true, true, true, 4.3, "Sayli Road, Silvassa", "सायली रोड, सिलवासा"],
  ["fac_gh_dmn", "government-hospital-daman", "IN2610000012", "Government Hospital, Marwad, Daman", "राजकीय अस्पताल, मारवाड़, दमन", "GOVERNMENT", "DN", "Daman", "Daman", "396210", 20.4158, 72.8388, "+91-260-2260388", null, 250, 20, "EIBDP7", true, true, false, 4.0, "Marwad, Nani Daman", "मारवाड़, नानी दमन"],

  // Jammu and Kashmir (JK) — 3
  ["fac_smhs_sgr", "smhs-hospital-srinagar", "IN0110000018", "SMHS Hospital, Srinagar", "एस.एम.एच.एस. अस्पताल, श्रीनगर", "GOVERNMENT", "JK", "Srinagar", "Srinagar", "190010", 34.0858, 74.7995, "+91-194-2504917", "+91-194-2504918", 920, 68, "EIBDPK7", true, true, true, 4.2, "Karan Nagar, Srinagar, J&K", "करण नगर, श्रीनगर, जम्मू और कश्मीर"],
  ["fac_skims_sgr", "skims-soura-srinagar", "IN0110000031", "Sher-i-Kashmir Institute (SKIMS), Soura", "शेर-ए-कश्मीर आयुर्विज्ञान संस्थान (स्किम्स), सौरा", "AIIMS_TERTIARY", "JK", "Srinagar", "Srinagar", "190011", 34.1362, 74.8005, "+91-194-2401013", null, 1100, 98, "EIBDPK7", true, true, true, 4.6, "Soura, Srinagar, J&K", "सौरा, श्रीनगर, जम्मू और कश्मीर"],
  ["fac_gmc_jmu", "gmc-hospital-jammu", "IN0110000088", "Government Medical College Hospital, Jammu", "राजकीय मेडिकल कॉलेज अस्पताल, जम्मू", "GOVERNMENT", "JK", "Jammu", "Jammu", "180001", 32.7351, 74.8559, "+91-191-2584290", null, 950, 70, "EIBDPK7", true, true, true, 4.2, "Bakshi Nagar, Jammu", "बख्शी नगर, जम्मू"],

  // Ladakh (LA) — 2
  ["fac_snm_leh", "snm-hospital-leh", "IN3710000009", "SNM District Hospital, Leh", "एस.एन.एम. ज़िला अस्पताल, लेह", "GOVERNMENT", "LA", "Leh", "Leh", "194101", 34.1526, 77.5771, "+91-1982-252014", "+91-1982-252360", 300, 22, "EIBDP7", true, true, false, 4.3, "Fort Road, Leh, Ladakh", "फोर्ट रोड, लेह, लद्दाख"],
  ["fac_dh_kgl", "district-hospital-kargil", "IN3710000014", "District Hospital Kargil", "ज़िला अस्पताल, कारगिल", "GOVERNMENT", "LA", "Kargil", "Kargil", "194103", 34.5539, 76.1349, "+91-1985-232258", null, 200, 14, "EIBDP7", true, true, false, 4.0, "Kurbathang, Kargil, Ladakh", "कुर्बाथांग, कारगिल, लद्दाख"],

  // Lakshadweep (LD) — 2
  ["fac_igh_kvt", "indira-gandhi-hospital-kavaratti", "IN3110000001", "Indira Gandhi Hospital, Kavaratti", "इंदिरा गांधी अस्पताल, कावरत्ती", "GOVERNMENT", "LD", "Kavaratti", "Kavaratti", "682555", 10.5667, 72.6417, "+91-4896-262272", "+91-4896-262312", 100, 8, "EIBDPK7", true, true, true, 4.2, "Kavaratti Island, Lakshadweep", "कावरत्ती द्वीप, लक्षद्वीप"],
  ["fac_chc_agt", "government-hospital-minicoy", "IN3110000004", "Government Hospital, Minicoy Island", "राजकीय अस्पताल, मिनिकॉय द्वीप", "COMMUNITY_HEALTH_CENTER", "LD", "Kavaratti", "Minicoy", "682559", 8.2869, 73.0500, "+91-4892-222233", null, 40, 2, "EDP7", true, true, false, 4.0, "Minicoy Island, Lakshadweep", "मिनिकॉय द्वीप, लक्षद्वीप"],

  // Puducherry (PY) — 2
  ["fac_jipmer_pdy", "jipmer-puducherry", "IN3410000003", "JIPMER Puducherry", "जिपमर पुदुचेरी", "AIIMS_TERTIARY", "PY", "Puducherry", "Puducherry", "605006", 11.9535, 79.7982, "+91-413-2298288", "+91-413-2296562", 2143, 195, "EIBDPK7", true, true, true, 4.7, "Dhanvantari Nagar, Gorimedu, Puducherry", "धन्वंतरि नगर, पुदुचेरी"],
  ["fac_igmcri_pdy", "igmcri-puducherry", "IN3410000018", "IGMCRI Hospital, Kadirkamam", "इंदिरा गांधी मेडिकल कॉलेज, पुदुचेरी", "GOVERNMENT", "PY", "Puducherry", "Puducherry", "605009", 11.9390, 79.7965, "+91-413-2277545", null, 750, 56, "EIBDPK7", true, true, true, 4.2, "Vazhudavoor Road, Kadirkamam, Puducherry", "वझुदावूर रोड, पुदुचेरी"],

  // Additional regional hospitals for dense national coverage (bringing total to 124)
  ["fac_chc_ajm", "jln-hospital-ajmer", "IN0810000320", "JLN Medical College Hospital, Ajmer", "जेएलएन मेडिकल कॉलेज अस्पताल, अजमेर", "GOVERNMENT", "RJ", "Jaipur", "Ajmer", "305001", 26.4628, 74.6331, "+91-145-2629125", null, 1180, 66, "EIBDPK7", true, true, false, 4.0, "Kala Bagh, Ajmer, Rajasthan", "काला बाग, अजमेर, राजस्थान"],
  ["fac_gmc_kota", "mbs-hospital-kota", "IN0810000352", "MBS Hospital, Kota", "एमबीएस अस्पताल, कोटा", "GOVERNMENT", "RJ", "Jaipur", "Kota", "324001", 25.1825, 75.8390, "+91-744-2323251", null, 980, 58, "EIBDP7", true, true, false, 3.9, "Nayapura, Kota, Rajasthan", "नयापुरा, कोटा, राजस्थान"],
  ["fac_snmc_agr", "sn-medical-college-agra", "IN0910000642", "S.N. Medical College Hospital, Agra", "एस.एन. मेडिकल कॉलेज अस्पताल, आगरा", "GOVERNMENT", "UP", "Lucknow", "Agra", "282002", 27.1865, 78.0061, "+91-562-2260353", null, 1200, 64, "EIBDPK7", true, true, false, 3.9, "Moti Katra, Agra, Uttar Pradesh", "मोती कटरा, आगरा, उत्तर प्रदेश"],
  ["fac_llrm_mrt", "llrm-medical-college-meerut", "IN0910000679", "LLRM Medical College Hospital, Meerut", "एलएलआरएम मेडिकल कॉलेज अस्पताल, मेरठ", "GOVERNMENT", "UP", "Lucknow", "Meerut", "250004", 28.9602, 77.7445, "+91-121-2760888", null, 1080, 62, "EIBDPK7", true, true, false, 4.0, "Garh Road, Meerut, Uttar Pradesh", "गढ़ रोड, मेरठ, उत्तर प्रदेश"],
  ["fac_bgh_bkr", "bokaro-general-hospital", "IN2010000210", "Bokaro General Hospital (SAIL)", "बोकारो जनरल अस्पताल", "TRUST", "JH", "Ranchi", "Bokaro", "827004", 23.6693, 86.1511, "+91-6542-242222", null, 910, 64, "EIBDPK7", true, true, true, 4.2, "Sector 4, Bokaro Steel City", "सेक्टर 4, बोकारो स्टील सिटी"],
  ["fac_tmh_jsr", "tata-main-hospital-jamshedpur", "IN2010000238", "Tata Main Hospital, Jamshedpur", "टाटा मेन अस्पताल, जमशेदपुर", "TRUST", "JH", "Ranchi", "Jamshedpur", "831001", 22.8046, 86.1829, "+91-657-6641010", null, 983, 88, "EIBDPK7", true, true, true, 4.5, "C Road West, Bistupur, Jamshedpur", "सी रोड वेस्ट, बिष्टुपुर, जमशेदपुर"],
  ["fac_gmc_aur", "gmch-chhatrapati-sambhajinagar", "IN2710000810", "GMCH Chhatrapati Sambhajinagar", "राजकीय मेडिकल कॉलेज अस्पताल, छत्रपति संभाजीनगर", "GOVERNMENT", "MH", "Pune", "Chhatrapati Sambhajinagar", "431001", 19.8886, 75.3189, "+91-240-2402412", null, 1177, 72, "EIBDPK7", true, true, true, 4.1, "Panchakki Road, Ghati", "पंचक्की रोड, घाटी"],
  ["fac_ruby_pun", "ruby-hall-clinic-pune", "IN2710000844", "Ruby Hall Clinic, Pune", "रूबी हॉल क्लिनिक, पुणे", "TRUST", "MH", "Pune", "Pune", "411001", 18.5335, 73.8774, "+91-20-66455100", "+91-20-66455200", 600, 130, "EIBDPK7", true, false, true, 4.5, "40 Sassoon Road, Sangamwadi, Pune", "40 ससून रोड, संगमवाड़ी, पुणे"],
  ["fac_gmc_thr", "gmc-thrissur", "IN3210000255", "Government Medical College, Thrissur", "राजकीय मेडिकल कॉलेज, त्रिशूर", "GOVERNMENT", "KL", "Ernakulam", "Thrissur", "680596", 10.6144, 76.2028, "+91-487-2200310", null, 1250, 74, "EIBDPK7", true, true, true, 4.3, "Mulagunnathukavu, Thrissur, Kerala", "मुलगुन्नथुकावु, त्रिशूर, केरल"],
  ["fac_kgh_rjy", "ggh-kakinada", "IN2810000265", "Government General Hospital, Kakinada", "राजकीय जनरल अस्पताल, काकीनाडा", "GOVERNMENT", "AP", "Visakhapatnam", "Kakinada", "533001", 16.9604, 82.2381, "+91-884-2373000", null, 1080, 62, "EIBDPK7", true, true, false, 4.0, "Ganganagar, Kakinada, AP", "गंगानगर, काकीनाडा"],
  ["fac_ggh_gnt", "ggh-guntur", "IN2810000290", "Government General Hospital, Guntur", "राजकीय जनरल अस्पताल, गुंटूर", "GOVERNMENT", "AP", "NTR (Vijayawada)", "Guntur", "522001", 16.3067, 80.4365, "+91-863-2222031", null, 1177, 68, "EIBDPK7", true, true, false, 4.0, "Kanna Vari Thota, Guntur", "कन्ना वारी थोटा, गुंटूर"],
  ["fac_tmch_tnj", "thanjavur-medical-college-hospital", "IN3310000405", "Thanjavur Medical College Hospital", "तंजावुर मेडिकल कॉलेज अस्पताल", "GOVERNMENT", "TN", "Chennai", "Thanjavur", "613004", 10.7595, 79.1045, "+91-4362-240851", null, 1300, 74, "EIBDPK7", true, true, true, 4.1, "Medical College Road, Thanjavur", "मेडिकल कॉलेज रोड, तंजावुर"],
  ["fac_gmc_trp", "kapv-mgm-hospital-tiruchirappalli", "IN3310000428", "MGM Government Hospital, Tiruchirappalli", "एमजीएम राजकीय अस्पताल, तिरुचिरापल्ली", "GOVERNMENT", "TN", "Madurai", "Tiruchirappalli", "620017", 10.8152, 78.6788, "+91-431-2771485", null, 1180, 68, "EIBDPK7", true, true, true, 4.2, "Periyamilaguparai, Trichy", "पेरियामिलागुपराई, त्रिची"],
  ["fac_gmc_bvn", "sir-t-hospital-bhavnagar", "IN2410000311", "Sir Takhtsinhji Hospital, Bhavnagar", "सर तख्तसिंहजी अस्पताल, भावनगर", "GOVERNMENT", "GJ", "Ahmedabad", "Bhavnagar", "364001", 21.7662, 72.1449, "+91-278-2420001", null, 850, 48, "EIBDPK7", true, true, false, 3.9, "Jail Road, Bhavnagar, Gujarat", "जेल रोड, भावनगर, गुजरात"],
  ["fac_ggh_jmn", "gg-hospital-jamnagar", "IN2410000342", "Guru Gobind Singh Govt. Hospital, Jamnagar", "गुरु गोबिंद सिंह राजकीय अस्पताल, जामनगर", "GOVERNMENT", "GJ", "Rajkot", "Jamnagar", "361008", 22.4785, 70.0680, "+91-288-2550204", null, 1500, 82, "EIBDPK7", true, true, false, 4.1, "Pandit Nehru Marg, Jamnagar", "पंडित नेहरू मार्ग, जामनगर"],
  ["fac_mkcg_brm", "mkcg-medical-college-berhampur", "IN2110000215", "MKCG Medical College & Hospital, Berhampur", "एमकेसीजी मेडिकल कॉलेज एवं अस्पताल, बरहमपुर", "GOVERNMENT", "OD", "Khordha", "Berhampur", "760004", 19.3149, 84.8087, "+91-680-2292746", null, 1280, 74, "EIBDPK7", true, true, false, 4.1, "Medical Bank Colony, Berhampur", "मेडिकल बैंक कॉलोनी, बरहमपुर"],
  ["fac_vimsar_brl", "vimsar-burla-sambalpur", "IN2110000248", "VIMSAR Hospital, Burla, Sambalpur", "विम्सार अस्पताल, बुर्ला, संबलपुर", "GOVERNMENT", "OD", "Cuttack", "Sambalpur", "768017", 21.5008, 83.8819, "+91-663-2430768", null, 1180, 66, "EIBDPK7", true, true, false, 4.0, "P.O. Burla, Sambalpur, Odisha", "बुर्ला, संबलपुर, ओडिशा"],
  ["fac_grmc_gwl", "grmc-jah-hospital-gwalior", "IN2310000265", "Gajra Raja Medical College & JAH, Gwalior", "गजरा राजा मेडिकल कॉलेज एवं जेएएच, ग्वालियर", "GOVERNMENT", "MP", "Bhopal", "Gwalior", "474009", 26.1972, 78.1656, "+91-751-2403400", null, 1280, 72, "EIBDPK7", true, true, false, 4.0, "Veer Savarkar Marg, Lashkar, Gwalior", "लश्कर, ग्वालियर, मध्य प्रदेश"],
  ["fac_ssmc_rew", "sanjay-gandhi-memorial-rewa", "IN2310000294", "Sanjay Gandhi Memorial Hospital, Rewa", "संजय गांधी मेमोरियल अस्पताल, रीवा", "GOVERNMENT", "MP", "Jabalpur", "Rewa", "486001", 24.5362, 81.3037, "+91-7662-251142", null, 1000, 48, "EIBDP7", true, true, false, 3.8, "Hospital Chowk, Rewa", "अस्पताल चौक, रीवा"],
  ["fac_kims_nlg", "ggh-nizamabad", "IN3610000201", "Government General Hospital, Nizamabad", "राजकीय जनरल अस्पताल, निजामाबाद", "GOVERNMENT", "TS", "Hyderabad", "Nizamabad", "503001", 18.6725, 78.0941, "+91-8462-220144", null, 500, 32, "EIBDPK7", true, true, false, 3.9, "Khaleelwadi, Nizamabad", "खलीलवाड़ी, निजामाबाद"],
  ["fac_bims_blg", "bims-hospital-belagavi", "IN2910000560", "Belagavi Institute of Medical Sciences (BIMS)", "बेलगावी आयुर्विज्ञान संस्थान (बिम्स)", "GOVERNMENT", "KA", "Dharwad", "Belagavi", "590001", 15.8648, 74.5138, "+91-831-2420173", null, 1180, 70, "EIBDPK7", true, true, false, 4.0, "Dr. B.R. Ambedkar Road, Belagavi", "डॉ. बी.आर. आंबेडकर रोड, बेलगावी"],
  ["fac_gims_klb", "gims-kalaburagi", "IN2910000592", "GIMS Teaching Hospital, Kalaburagi", "जिम्स शिक्षण अस्पताल, कलबुर्गी", "GOVERNMENT", "KA", "Bengaluru Urban", "Kalaburagi", "585105", 17.3297, 76.8343, "+91-8472-220307", null, 750, 50, "EIBDPK7", true, true, false, 4.0, "Sedam Road, Kalaburagi", "सेडम रोड, कलबुर्गी"],
  ["fac_tmh_dgp", "durgapur-sub-divisional-hospital", "IN1910000512", "Durgapur Sub-Divisional Hospital", "दुर्गापुर उप-मंडल अस्पताल", "GOVERNMENT", "WB", "Kolkata", "Durgapur", "713206", 23.5416, 87.3195, "+91-343-2562241", null, 350, 22, "EIBDP7", false, false, false, 3.7, "Bidhan Nagar, Durgapur", "विधान नगर, दुर्गापुर"],
  ["fac_gmc_jml", "gmch-jorhat", "IN1810000285", "Jorhat Medical College & Hospital", "जोरहाट मेडिकल कॉलेज एवं अस्पताल", "GOVERNMENT", "AS", "Dibrugarh", "Jorhat", "785001", 26.7465, 94.1986, "+91-376-2370107", null, 600, 38, "EIBDP7", true, true, false, 4.0, "Kushal Konwar Path, Jorhat", "कुशल कोंवर पथ, जोरहाट"],
  ["fac_gmc_tzp", "tezpur-medical-college-hospital", "IN1810000311", "Tezpur Medical College & Hospital", "तेजपुर मेडिकल कॉलेज एवं अस्पताल", "GOVERNMENT", "AS", "Kamrup Metro", "Tezpur", "784010", 26.6338, 92.7926, "+91-3712-241305", null, 500, 32, "EIBDP7", true, true, false, 3.9, "Bihaguri, Tezpur, Assam", "बिहागुरी, तेजपुर, असम"],
  ["fac_gmc_pat", "rajindra-hospital-patiala", "IN0310000180", "Rajindra Hospital, Patiala", "राजिंदरा अस्पताल, पटियाला", "GOVERNMENT", "PB", "Ludhiana", "Patiala", "147001", 30.3267, 76.3869, "+91-175-2212018", null, 1100, 72, "EIBDPK7", true, true, false, 4.0, "Sangrur Road, Patiala, Punjab", "संगरूर रोड, पटियाला"],
  ["fac_kalp_knl", "kalpana-chawla-gmc-karnal", "IN0610000215", "Kalpana Chawla Govt. Medical College, Karnal", "कल्पना चावला राजकीय मेडिकल कॉलेज, करनाल", "GOVERNMENT", "HR", "Rohtak", "Karnal", "132001", 29.6857, 76.9905, "+91-184-2266252", null, 550, 44, "EIBDPK7", true, true, true, 4.2, "Model Town Road, Karnal, Haryana", "मॉडल टाउन रोड, करनाल"],
  ["fac_hald_ntl", "susheela-tiwari-hospital-haldwani", "IN0510000130", "Dr. Susheela Tiwari Govt. Hospital, Haldwani", "डॉ. सुशीला तिवारी राजकीय अस्पताल, हल्द्वानी", "GOVERNMENT", "UK", "Dehradun", "Haldwani", "263139", 29.2183, 79.5130, "+91-5946-234268", null, 690, 46, "EIBDPK7", true, true, false, 3.9, "Rampur Road, Haldwani, Nainital", "रामपुर रोड, हल्द्वानी, नैनीताल"],
  ["fac_aiims_bpr", "aiims-bilaspur-hp", "IN0210000112", "AIIMS Bilaspur, Himachal Pradesh", "अखिल भारतीय आयुर्विज्ञान संस्थान, बिलासपुर", "AIIMS_TERTIARY", "HP", "Shimla", "Bilaspur", "174001", 31.3514, 76.7689, "+91-1978-292575", null, 750, 68, "EIBDPK7", true, true, true, 4.5, "Kothipura, Bilaspur, Himachal Pradesh", "कोठीपुरा, बिलासपुर, हिमाचल प्रदेश"],
  ["fac_gmc_jgd", "late-baliram-kashyap-gmc-jagdalpur", "IN2210000160", "GMC Hospital (Dimrapal), Jagdalpur", "राजकीय मेडिकल कॉलेज अस्पताल, जगदलपुर", "GOVERNMENT", "CG", "Raipur", "Jagdalpur", "494001", 19.0785, 81.9964, "+91-7782-222502", null, 600, 32, "EIBDP7", false, true, false, 3.8, "Dimrapal, Bastar, Chhattisgarh", "डिमरापाल, बस्तर, छत्तीसगढ़"],
  ["fac_gmc_gaya", "anmmch-gaya", "IN1010000280", "Anugrah Narayan Magadh Medical College, Gaya", "अनुग्रह नारायण मगध मेडिकल कॉलेज, गया", "GOVERNMENT", "BR", "Patna", "Gaya", "823001", 24.7811, 84.9806, "+91-631-2220144", null, 580, 38, "EIBDP7", true, true, false, 3.8, "Sherghati Road, Gaya, Bihar", "शेरघाटी रोड, गया, बिहार"],
  ["fac_gmc_slp", "solapur-civil-hospital", "IN2710000902", "Dr. V.M. GMC Civil Hospital, Solapur", "डॉ. वी.एम. सिविल अस्पताल, सोलापुर", "GOVERNMENT", "MH", "Pune", "Solapur", "413003", 17.6599, 75.9064, "+91-217-2749401", null, 750, 48, "EIBDPK7", true, true, false, 3.9, "Civil Chowk, Solapur", "सिविल चौक, सोलापुर"],
  ["fac_gmc_mrh", "civil-hospital-bikaner", "IN0810000399", "PBM Hospital (SPMC), Bikaner", "पीबीएम अस्पताल, बीकानेर", "GOVERNMENT", "RJ", "Jodhpur", "Bikaner", "334001", 28.0079, 73.3292, "+91-151-2226344", null, 1500, 82, "EIBDPK7", true, true, false, 4.1, "PBM Hospital Road, Bikaner", "पीबीएम अस्पताल रोड, बीकानेर"],
  ["fac_chc_kls", "district-hospital-bhuj", "IN2410000398", "GK General Hospital, Bhuj, Kutch", "जीके जनरल अस्पताल, भुज, कच्छ", "TRUST", "GJ", "Rajkot", "Bhuj", "370001", 23.2420, 69.6669, "+91-2832-250150", null, 750, 52, "EIBDPK7", true, true, true, 4.2, "Lotus Colony, Hospital Road, Bhuj", "लोटस कॉलोनी, भुज, कच्छ"],
  ["fac_gmc_nlg", "gmc-nanded", "IN2710000940", "Dr. Shankarrao Chavan GMC Hospital, Nanded", "डॉ. शंकरराव चव्हाण राजकीय मेडिकल कॉलेज, नांदेड़", "GOVERNMENT", "MH", "Nagpur", "Nanded", "431606", 19.1383, 77.3210, "+91-2462-229541", null, 600, 40, "EIBDP7", false, true, false, 3.7, "Vishnupuri, Nanded, Maharashtra", "विष्णुपुरी, नांदेड़"],
  ["fac_dh_jbp2", "chc-jaisalmer", "IN0810000442", "Sri Jawahar District Hospital, Jaisalmer", "श्री जवाहर ज़िला अस्पताल, जैसलमेर", "COMMUNITY_HEALTH_CENTER", "RJ", "Jodhpur", "Jaisalmer", "345001", 26.9157, 70.9083, "+91-2992-252343", null, 150, 10, "EIDP7", true, true, false, 3.8, "Gandhi Colony, Jaisalmer", "गांधी कॉलोनी, जैसलमेर"],
  ["fac_dh_ktm", "district-hospital-kottayam", "IN3210000299", "Government Medical College, Kottayam", "राजकीय मेडिकल कॉलेज, कोट्टायम", "GOVERNMENT", "KL", "Ernakulam", "Kottayam", "686008", 9.6152, 76.5190, "+91-481-2597284", null, 1450, 96, "EIBDPK7", true, true, true, 4.4, "Gandhinagar, Arpookara, Kottayam", "गांधीनगर, कोट्टायम, केरल"],
  ["fac_gmc_jbl", "gmc-prayagraj", "IN0910000720", "Swaroop Rani Nehru (MLNMC) Hospital, Prayagraj", "स्वरूप रानी नेहरू अस्पताल, प्रयागराज", "GOVERNMENT", "UP", "Varanasi", "Prayagraj", "211002", 25.4426, 81.8442, "+91-532-2256343", null, 1180, 74, "EIBDPK7", true, true, false, 4.0, "Lowther Road, George Town, Prayagraj", "जॉर्ज टाउन, प्रयागराज"],
  ["fac_gmc_knl", "ggh-kurnool", "IN2810000332", "Government General Hospital, Kurnool", "राजकीय जनरल अस्पताल, कुरनूल", "GOVERNMENT", "AP", "Tirupati", "Kurnool", "518002", 15.8281, 78.0373, "+91-8518-255102", null, 1050, 62, "EIBDPK7", true, true, false, 4.0, "Budhawarpet, Kurnool", "बुधवारपेट, कुरनूल"],
  ["fac_gmc_slm", "mohan-kumaramangalam-salem", "IN3310000488", "Mohan Kumaramangalam MCH, Salem", "मोहन कुमारमंगलम मेडिकल कॉलेज अस्पताल, सेलम", "GOVERNMENT", "TN", "Coimbatore", "Salem", "636001", 11.6537, 78.1518, "+91-427-2383313", null, 1080, 68, "EIBDPK7", true, true, true, 4.1, "Fort Main Road, Salem", "फोर्ट मेन रोड, सेलम"],
  ["fac_chc_alw", "sardar-patel-bikaner-alwar", "IN0810000490", "Rajiv Gandhi General Hospital, Alwar", "राजीव गांधी जनरल अस्पताल, अलवर", "GOVERNMENT", "RJ", "Jaipur", "Alwar", "301001", 27.5530, 76.6346, "+91-144-2337530", null, 450, 26, "EIBDP7", false, true, false, 3.8, "Hospital Road, Alwar", "अस्पताल रोड, अलवर"],
  ["fac_chc_rgh", "district-hospital-ratnagiri", "IN2710000991", "District Civil Hospital, Ratnagiri", "ज़िला सिविल अस्पताल, रत्नागिरी", "GOVERNMENT", "MH", "Mumbai", "Ratnagiri", "415612", 16.9902, 73.3120, "+91-2352-222361", null, 300, 18, "EIBDP7", true, true, false, 3.9, "Jail Road, Ratnagiri", "जेल रोड, रत्नागिरी"],
  ["fac_dh_mdl", "gmc-midnapore", "IN1910000590", "Midnapore Medical College & Hospital", "मेदिनीपुर मेडिकल कॉलेज एवं अस्पताल", "GOVERNMENT", "WB", "Kolkata", "Midnapore", "721101", 22.4257, 87.3199, "+91-3222-274321", null, 1020, 60, "EIBDP7", true, true, false, 3.9, "Vidyasagar Road, Midnapore", "विद्यासागर रोड, मेदिनीपुर"],
  ["fac_dh_jnr", "gmc-jhansi", "IN0910000780", "Maharani Laxmi Bai Medical College, Jhansi", "महारानी लक्ष्मी बाई मेडिकल कॉलेज, झांसी", "GOVERNMENT", "UP", "Kanpur Nagar", "Jhansi", "284128", 25.4484, 78.6130, "+91-510-2320324", null, 900, 52, "EIBDPK7", true, true, false, 3.9, "Kanpur Road, Jhansi", "कानपुर रोड, झांसी"],
  ["fac_dh_brp", "district-hospital-baripada", "IN2110000299", "PRM Medical College & Hospital, Baripada", "पीआरएम मेडिकल कॉलेज एवं अस्पताल, बारीपदा", "GOVERNMENT", "OD", "Cuttack", "Baripada", "757001", 21.9333, 86.7333, "+91-6792-252512", null, 650, 32, "EIBDP7", true, true, false, 3.8, "Rangamatia, Baripada, Mayurbhanj", "बारीपदा, मयूरभंज, ओडिशा"],
];

function buildFacilities(): SeedFacility[] {
  const nowIso = new Date().toISOString();
  const verifiedIso = new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString();

  return FACILITY_TUPLES.map((t, index) => {
    const [
      id,
      slug,
      hfrId,
      name,
      nameHi,
      facilityType,
      stateCode,
      district,
      city,
      pincode,
      latitude,
      longitude,
      phone,
      emergencyPhone,
      totalBeds,
      icuBeds,
      flags,
      isVerified,
      ayushmanEmpaneled,
      abdmIntegrated,
      rating,
      addressEn,
      addressHi,
    ] = t;

    const stateMeta = findStateMeta(stateCode);
    if (!stateMeta) {
      throw new Error(`Unknown state code in national-seed: ${stateCode}`);
    }
    if (!isWithinIndiaBounds(latitude, longitude)) {
      throw new Error(`Facility ${id} out of India bounds: ${latitude}, ${longitude}`);
    }

    const hasEmergency = flags.includes("E");
    const hasIcu = flags.includes("I");
    const hasBloodBank = flags.includes("B");
    const hasDelivery = flags.includes("D");
    const hasPediatrics = flags.includes("P");
    const hasDialysis = flags.includes("K");
    const is24x7 = flags.includes("7");

    const schemes: string[] = [];
    if (ayushmanEmpaneled) schemes.push("PM-JAY");
    if (facilityType === "AIIMS_TERTIARY" || facilityType === "GOVERNMENT") {
      schemes.push("NHM");
    }
    if (abdmIntegrated) schemes.push("ABDM");
    if (hasDelivery) schemes.push("JSY");

    const specialties: string[] = ["General Medicine"];
    if (hasEmergency) specialties.push("Emergency Medicine");
    if (hasPediatrics) specialties.push("Paediatrics");
    if (hasDelivery) specialties.push("Obstetrics & Gynaecology");
    if (hasDialysis) specialties.push("Nephrology");
    if (totalBeds >= 900 || facilityType === "AIIMS_TERTIARY") {
      specialties.push("Cardiology", "Orthopaedics");
    }
    if (slug.includes("nimhans")) {
      specialties.splice(0, specialties.length, "Psychiatry", "Neurology", "Neurosurgery", "Emergency Medicine");
    }
    if (slug.includes("tata-memorial")) {
      specialties.splice(0, specialties.length, "Oncology", "Surgical Oncology", "Radiotherapy");
    }
    if (slug.includes("un-mehta")) {
      specialties.splice(0, specialties.length, "Cardiology", "Cardiothoracic Surgery", "Emergency Medicine");
    }

    const taglineEn =
      facilityType === "AIIMS_TERTIARY"
        ? "National tertiary referral and specialist care centre"
        : facilityType === "GOVERNMENT"
          ? `Public teaching & district referral hospital in ${city}`
          : facilityType === "TRUST"
            ? `Charitable trust multispecialty hospital serving ${city}`
            : facilityType === "COMMUNITY_HEALTH_CENTER"
              ? `Primary & emergency community health centre serving ${city}`
              : `Multi-speciality acute care hospital in ${city}`;

    const taglineHi =
      facilityType === "AIIMS_TERTIARY"
        ? "राष्ट्रीय तृतीयक रेफरल एवं विशेषज्ञ चिकित्सा केंद्र"
        : facilityType === "GOVERNMENT"
          ? `${city} का प्रमुख सरकारी एवं रेफरल अस्पताल`
          : facilityType === "TRUST"
            ? `${city} में धर्मार्थ ट्रस्ट मल्टीस्पेशियलिटी अस्पताल`
            : facilityType === "COMMUNITY_HEALTH_CENTER"
              ? `${city} में सामुदायिक एवं आपातकालीन स्वास्थ्य केंद्र`
              : `${city} में मल्टीस्पेशियलिटी अस्पताल`;

    return {
      id,
      slug,
      hfrId,
      name,
      nameHi,
      taglineEn,
      taglineHi,
      facilityType,
      addressEn,
      addressHi,
      city,
      district,
      state: stateMeta.nameEn,
      pincode,
      latitude,
      longitude,
      phone,
      emergencyPhone,
      website: facilityType === "AIIMS_TERTIARY" ? `https://www.${slug.replace(/[^a-z0-9]/g, "")}.edu.in` : null,
      isVerified,
      verifiedAt: isVerified ? verifiedIso : null,
      hasEmergency,
      hasIcu,
      hasBloodBank,
      hasDelivery,
      hasPediatrics,
      hasDialysis,
      is24x7,
      ayushmanEmpaneled,
      abdmIntegrated,
      totalBeds,
      icuBeds,
      ventilators: Math.max(2, Math.round(icuBeds * 0.48)),
      schemes,
      specialties,
      rating,
      source: "data.gov.in",
      sourceDatasetId: "nin-health-facilities-2026",
      sourceRecordId: `NIN-${String(100001 + index)}`,
      license: "GODL-India",
      ingestedAt: nowIso,
    };
  });
}

const STANDALONE_BLOOD_CENTRES: ReadonlyArray<{
  id: string;
  slug: string;
  code: string;
  name: string;
  nameHi: string;
  category: SeedBloodCentreCategory;
  stateCode: string;
  district: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  phone: string;
  addressEn: string;
  addressHi: string;
}> = [
  { id: "bc_ircs_del", slug: "indian-red-cross-hq-blood-bank-delhi", code: "ERK-DL-0001", name: "Indian Red Cross Society National HQ Blood Bank", nameHi: "भारतीय रेड क्रॉस सोसाइटी राष्ट्रीय मुख्यालय रक्त केंद्र", category: "RED_CROSS", stateCode: "DL", district: "Central Delhi", city: "New Delhi", pincode: "110001", lat: 28.6219, lng: 77.2090, phone: "+91-11-23711551", addressEn: "1 Red Cross Road, Parliament Street, New Delhi", addressHi: "1 रेड क्रॉस रोड, संसद मार्ग, नई दिल्ली" },
  { id: "bc_rotary_del", slug: "rotary-blood-bank-tuglakabad", code: "ERK-DL-0042", name: "Rotary Blood Bank, New Delhi", nameHi: "रोटरी रक्त बैंक, नई दिल्ली", category: "CHARITABLE", stateCode: "DL", district: "South Delhi", city: "New Delhi", pincode: "110062", lat: 28.5142, lng: 77.2698, phone: "+91-11-66451000", addressEn: "56-57 Tughlakabad Institutional Area, New Delhi", addressHi: "56-57 तुगलकाबाद संस्थानिक क्षेत्र, नई दिल्ली" },
  { id: "bc_ircs_pat", slug: "red-cross-blood-bank-patna", code: "ERK-BR-0003", name: "Indian Red Cross Society Blood Bank, Patna", nameHi: "भारतीय रेड क्रॉस सोसाइटी रक्त केंद्र, पटना", category: "RED_CROSS", stateCode: "BR", district: "Patna", city: "Patna", pincode: "800001", lat: 25.6190, lng: 85.1445, phone: "+91-612-2219234", addressEn: "North Gandhi Maidan, Patna", addressHi: "उत्तर गांधी मैदान, पटना" },
  { id: "bc_think_mum", slug: "indian-red-cross-mumbai-blood-bank", code: "ERK-MH-0008", name: "Indian Red Cross Society Blood Bank, Mumbai", nameHi: "भारतीय रेड क्रॉस सोसाइटी रक्त केंद्र, मुंबई", category: "RED_CROSS", stateCode: "MH", district: "Mumbai", city: "Mumbai", pincode: "400001", lat: 18.9278, lng: 72.8312, phone: "+91-22-22663560", addressEn: "141 Shahid Bhagat Singh Rd, Fort, Mumbai", addressHi: "141 शहीद भगत सिंह रोड, फोर्ट, मुंबई" },
  { id: "bc_sankalp_blr", slug: "rashtrotthana-blood-centre-bengaluru", code: "ERK-KA-0011", name: "Rashtrotthana Blood Centre, Bengaluru", nameHi: "राष्ट्रोट्थान रक्त केंद्र, बेंगलुरु", category: "CHARITABLE", stateCode: "KA", district: "Bengaluru Urban", city: "Bengaluru", pincode: "560019", lat: 12.9482, lng: 77.5610, phone: "+91-80-26612730", addressEn: "Kempegowda Nagar, Bengaluru", addressHi: "केम्पेगौड़ा नगर, बेंगलुरु" },
  { id: "bc_ircs_che", slug: "indian-red-cross-chennai-blood-bank", code: "ERK-TN-0005", name: "Indian Red Cross Society Blood Bank, Egmore", nameHi: "भारतीय रेड क्रॉस रक्त केंद्र, एग्मोर, चेन्नई", category: "RED_CROSS", stateCode: "TN", district: "Chennai", city: "Chennai", pincode: "600008", lat: 13.0728, lng: 80.2610, phone: "+91-44-28554548", addressEn: "32 Red Cross Road, Egmore, Chennai", addressHi: "32 रेड क्रॉस रोड, एग्मोर, चेन्नई" },
  { id: "bc_central_kol", slug: "central-blood-bank-maniktala-kolkata", code: "ERK-WB-0002", name: "Central Blood Bank, Maniktala, Kolkata", nameHi: "केंद्रीय रक्त बैंक, मानिकतला, कोलकाता", category: "GOVERNMENT", stateCode: "WB", district: "Kolkata", city: "Kolkata", pincode: "700054", lat: 22.5872, lng: 88.3745, phone: "+91-33-23510619", addressEn: "205 Vivekananda Road, Maniktala, Kolkata", addressHi: "205 विवेकानंद रोड, मानिकतला, कोलकाता" },
  { id: "bc_prathama_ahm", slug: "prathama-blood-centre-ahmedabad", code: "ERK-GJ-0006", name: "Prathama Blood Centre, Ahmedabad", nameHi: "प्रथमा रक्त केंद्र, अहमदाबाद", category: "CHARITABLE", stateCode: "GJ", district: "Ahmedabad", city: "Ahmedabad", pincode: "380007", lat: 23.0056, lng: 72.5594, phone: "+91-79-26600101", addressEn: "Behind Jivraj Mehta Hospital, Vasna, Ahmedabad", addressHi: "वासना, अहमदाबाद" },
  { id: "bc_chiranjeevi_hyd", slug: "indian-red-cross-vidyanagar-hyderabad", code: "ERK-TS-0009", name: "Indian Red Cross Blood Bank, Vidyanagar", nameHi: "भारतीय रेड क्रॉस रक्त केंद्र, विद्यानगर, हैदराबाद", category: "RED_CROSS", stateCode: "TS", district: "Hyderabad", city: "Hyderabad", pincode: "500044", lat: 17.4021, lng: 78.5108, phone: "+91-40-27633087", addressEn: "Vidyanagar, Hyderabad", addressHi: "विद्यानगर, हैदराबाद" },
  { id: "bc_sdm_jpr", slug: "swasthya-kalyan-blood-bank-jaipur", code: "ERK-RJ-0007", name: "Swasthya Kalyan Blood Centre, Jaipur", nameHi: "स्वास्थ्य कल्याण रक्त केंद्र, जयपुर", category: "CHARITABLE", stateCode: "RJ", district: "Jaipur", city: "Jaipur", pincode: "302015", lat: 26.8758, lng: 75.7924, phone: "+91-141-2740301", addressEn: "10-B Institutional Area, Jhalana, Jaipur", addressHi: "झालाना संस्थानिक क्षेत्र, जयपुर" },
  { id: "bc_ima_koc", slug: "ima-blood-bank-kochi", code: "ERK-KL-0004", name: "IMA Voluntary Blood Bank, Kochi", nameHi: "आईएमए स्वैच्छिक रक्त बैंक, कोच्चि", category: "CHARITABLE", stateCode: "KL", district: "Ernakulam", city: "Kochi", pincode: "682016", lat: 9.9698, lng: 76.2912, phone: "+91-484-2361982", addressEn: "Behind TDM Hall, Ernakulam, Kochi", addressHi: "टीडीएम हॉल के पीछे, कोच्चि" },
  { id: "bc_ircs_lko", slug: "red-cross-blood-bank-lucknow", code: "ERK-UP-0005", name: "Indian Red Cross Blood Centre, Lucknow", nameHi: "भारतीय रेड क्रॉस रक्त केंद्र, लखनऊ", category: "RED_CROSS", stateCode: "UP", district: "Lucknow", city: "Lucknow", pincode: "226001", lat: 26.8542, lng: 80.9388, phone: "+91-522-2231669", addressEn: "Kaiserbagh, Lucknow, UP", addressHi: "कैसरबाग, लखनऊ, उत्तर प्रदेश" },
];

function buildBloodCentres(facilities: SeedFacility[]): SeedBloodCentre[] {
  const syncedAt = new Date(Date.now() - 1000 * 60 * 18).toISOString();
  const centres: SeedBloodCentre[] = [];

  // 12 standalone / Red Cross centres
  for (const sc of STANDALONE_BLOOD_CENTRES) {
    const stateMeta = findStateMeta(sc.stateCode);
    if (!stateMeta) continue;
    centres.push({
      id: sc.id,
      slug: sc.slug,
      externalCode: sc.code,
      facilityId: null,
      name: sc.name,
      nameHi: sc.nameHi,
      category: sc.category,
      addressEn: sc.addressEn,
      addressHi: sc.addressHi,
      city: sc.city,
      district: sc.district,
      state: stateMeta.nameEn,
      pincode: sc.pincode,
      latitude: sc.lat,
      longitude: sc.lng,
      phone: sc.phone,
      emergencyPhone: sc.phone,
      licenseNumber: `BB-${sc.stateCode}-${sc.code.slice(-4)}`,
      is24x7: true,
      isVerified: true,
      source: "ERAKTKOSH_SYNC",
      lastSyncedAt: syncedAt,
    });
  }

  // Add 48 hospital-attached centres (first pick one per state/UT, then major hubs) -> total 60!
  const chosenIds = new Set<string>();
  const selectedFacilities: SeedFacility[] = [];

  // Guarantee one blood bank facility per state/UT where available
  for (const st of INDIA_STATES_AND_UTS) {
    const fac = facilities.find(
      (f) => f.state === st.nameEn && f.hasBloodBank && !chosenIds.has(f.id),
    );
    if (fac && selectedFacilities.length < 48) {
      chosenIds.add(fac.id);
      selectedFacilities.push(fac);
    }
  }

  // Priority tertiary & famous hospitals next
  const priorityIds = [
    "fac_aiims_del", "fac_safdarjung", "fac_lnjp_del", "fac_aiims_pat", "fac_pmch_pat",
    "fac_kem_mum", "fac_tmh_mum", "fac_nimhans_blr", "fac_victoria_blr", "fac_cmc_vlr",
    "fac_rgggh_che", "fac_kgmu_lko", "fac_sgpgi_lko", "fac_bhu_vns", "fac_sskm_kol",
    "fac_aiims_bbs", "fac_aiims_jdh", "fac_aiims_bpl", "fac_aiims_rpr", "fac_aiims_ngp",
    "fac_aiims_ghy", "fac_aiims_rsk", "fac_pgimer_chd", "fac_jipmer_pdy", "fac_gbpant_ixz",
    "fac_igh_kvt", "fac_snm_leh", "fac_smhs_sgr", "fac_gmch_ghy", "fac_nims_hyd",
  ];
  for (const pid of priorityIds) {
    if (selectedFacilities.length >= 48) break;
    const fac = facilities.find((f) => f.id === pid && f.hasBloodBank && !chosenIds.has(f.id));
    if (fac) {
      chosenIds.add(fac.id);
      selectedFacilities.push(fac);
    }
  }

  // Fill remaining up to 48
  for (const fac of facilities) {
    if (selectedFacilities.length >= 48) break;
    if (fac.hasBloodBank && !chosenIds.has(fac.id)) {
      chosenIds.add(fac.id);
      selectedFacilities.push(fac);
    }
  }

  selectedFacilities.forEach((fac, idx) => {
    const stateMeta = findStateMeta(fac.state);
    const codeSuffix = String(100 + idx).padStart(4, "0");
    centres.push({
      id: `bc_${fac.id.replace(/^fac_/, "")}`,
      slug: `${fac.slug}-blood-centre`,
      externalCode: `ERK-${stateMeta?.code ?? "IN"}-${codeSuffix}`,
      facilityId: fac.id,
      name: `${fac.name} Blood Centre`,
      nameHi: `${fac.nameHi} रक्त केंद्र`,
      category:
        fac.facilityType === "TRUST"
          ? "CHARITABLE"
          : fac.facilityType === "PRIVATE"
            ? "PRIVATE"
            : "HOSPITAL_ATTACHED",
      addressEn: fac.addressEn,
      addressHi: fac.addressHi,
      city: fac.city,
      district: fac.district,
      state: fac.state,
      pincode: fac.pincode,
      latitude: fac.latitude,
      longitude: fac.longitude,
      phone: fac.emergencyPhone ?? fac.phone,
      emergencyPhone: fac.emergencyPhone,
      licenseNumber: `HBB-${stateMeta?.code ?? "IN"}-${codeSuffix}`,
      is24x7: fac.is24x7,
      isVerified: fac.isVerified,
      source: "ERAKTKOSH_SYNC",
      lastSyncedAt: syncedAt,
    });
  });

  return centres;
}

const BLOOD_GROUPS: ReadonlyArray<BloodGroupEnum> = [
  "A_POS",
  "A_NEG",
  "B_POS",
  "B_NEG",
  "AB_POS",
  "AB_NEG",
  "O_POS",
  "O_NEG",
];

const BLOOD_COMPONENTS: ReadonlyArray<BloodComponentEnum> = [
  "WHOLE_BLOOD",
  "PRBC",
  "PLATELETS",
  "PLASMA",
];

function statusForUnits(units: number): SeedStockStatus {
  if (units <= 0) return "UNAVAILABLE";
  if (units <= 3) return "CRITICAL";
  if (units <= 8) return "LOW";
  return "AVAILABLE";
}

function buildBloodStocks(centres: SeedBloodCentre[]): SeedBloodStock[] {
  const nowMs = Date.now();
  const stocks: SeedBloodStock[] = [];

  centres.forEach((centre, cIdx) => {
    // Deterministic realistic stock profile across all 8 groups x 2-3 components
    // (~16 rows per centre = ~960 stock rows covering every blood group & component)
    const isStaleCentre = cIdx % 6 === 5; // ~16% centres stale (>6h old) so warning badges fire
    const isVeryStaleCentre = cIdx % 14 === 13; // >24h old for strong phone-confirmation banner

    const baseAgeMinutes = isVeryStaleCentre
      ? 1620 + (cIdx % 180)
      : isStaleCentre
        ? 450 + (cIdx % 210)
        : 12 + ((cIdx * 7) % 160);

    BLOOD_GROUPS.forEach((bloodGroup, gIdx) => {
      // Every group gets PRBC + one rotating component; major centres get WHOLE_BLOOD & PLATELETS/PLASMA
      const primaryComp: BloodComponentEnum = BLOOD_COMPONENTS[(cIdx + gIdx) % 4] ?? "PRBC";
      const componentSet = new Set<BloodComponentEnum>(["PRBC", primaryComp]);
      if (cIdx % 2 === 0 && (bloodGroup === "O_POS" || bloodGroup === "O_NEG" || bloodGroup === "A_POS" || bloodGroup === "B_POS")) {
        componentSet.add("WHOLE_BLOOD");
        componentSet.add("PLATELETS");
      }
      if (cIdx % 3 === 0 && (bloodGroup === "AB_POS" || bloodGroup === "O_POS")) {
        componentSet.add("PLASMA");
      }

      const isRareGroup = bloodGroup.endsWith("_NEG");
      const components = Array.from(componentSet);

      components.forEach((component, kIdx) => {
        const seedHash = (cIdx * 31 + gIdx * 17 + kIdx * 13) % 29;
        let units = isRareGroup ? Math.max(0, (seedHash % 10) - 2) : 4 + (seedHash % 26);
        // Ensure some UNAVAILABLE (0) and CRITICAL (1-3) slots exist realistically
        if (seedHash === 0 && isRareGroup) units = 0;
        if (seedHash === 3 && component === "PLATELETS") units = 2;
        // Island centres hold smaller realistic pools
        if (centre.state === "Lakshadweep") {
          units = Math.min(units, isRareGroup ? 3 : 9);
        }

        const rowAgeMin =
          baseAgeMinutes + ((gIdx * 5 + kIdx * 9) % (isStaleCentre ? 90 : 35));
        const componentSubtype =
          component === "PLATELETS"
            ? (cIdx + gIdx) % 2 === 0
              ? "RDP"
              : "SDP"
            : component === "PLASMA"
              ? "FFP"
              : null;

        stocks.push({
          id: `stk_${centre.id}_${bloodGroup.toLowerCase()}_${component.toLowerCase()}`,
          bloodCentreId: centre.id,
          bloodGroup,
          component,
          componentSubtype,
          unitsAvailable: units,
          status: statusForUnits(units),
          source: "ERAKTKOSH_SYNC",
          lastUpdatedAt: new Date(nowMs - rowAgeMin * 60_000).toISOString(),
        });
      });
    });
  });

  return stocks;
}

const COUNCIL_MAP: Record<string, { en: string; hi: string }> = {
  NMC: { en: "National Medical Commission", hi: "राष्ट्रीय चिकित्सा आयोग" },
  DMC: { en: "Delhi Medical Council", hi: "दिल्ली मेडिकल काउंसिल" },
  MMC: { en: "Maharashtra Medical Council", hi: "महाराष्ट्र मेडिकल काउंसिल" },
  KMC: { en: "Karnataka Medical Council", hi: "कर्नाटक मेडिकल काउंसिल" },
  TNMC: { en: "Tamil Nadu Medical Council", hi: "तमिलनाडु मेडिकल काउंसिल" },
  UPMC: { en: "Uttar Pradesh Medical Council", hi: "उत्तर प्रदेश मेडिकल काउंसिल" },
  WBMC: { en: "West Bengal Medical Council", hi: "पश्चिम बंगाल मेडिकल काउंसिल" },
  BMC: { en: "Bihar Council of Medical Registration", hi: "बिहार मेडिकल रजिस्ट्रेशन काउंसिल" },
  GMC: { en: "Gujarat Medical Council", hi: "गुजरात मेडिकल काउंसिल" },
  RMC: { en: "Rajasthan Medical Council", hi: "राजस्थान मेडिकल काउंसिल" },
  TCMC: { en: "Travancore-Cochin Medical Councils", hi: "त्रावणकोर-कोचीन मेडिकल काउंसिल" },
  TSMC: { en: "Telangana State Medical Council", hi: "तेलंगाना स्टेट मेडिकल काउंसिल" },
  PMC: { en: "Punjab Medical Council", hi: "पंजाब मेडिकल काउंसिल" },
  OCMR: { en: "Odisha Council of Medical Registration", hi: "ओडिशा मेडिकल रजिस्ट्रेशन काउंसिल" },
  AMC: { en: "Assam Council of Medical Registration", hi: "असम मेडिकल रजिस्ट्रेशन काउंसिल" },
  MPMC: { en: "Madhya Pradesh Medical Council", hi: "मध्य प्रदेश मेडिकल काउंसिल" },
  APMC: { en: "Andhra Pradesh Medical Council", hi: "आंध्र प्रदेश मेडिकल काउंसिल" },
  JKMC: { en: "J&K Medical Council", hi: "जम्मू और कश्मीर मेडिकल काउंसिल" },
};

type DoctorTuple = readonly [
  id: string,
  councilCode: string,
  regNo: string,
  fullName: string,
  fullNameHi: string,
  specialty: string,
  specialtyHi: string,
  quals: ReadonlyArray<string>,
  regYear: number,
  status: VerificationStatusValue,
  facilityId: string,
  roleEn: string,
  roleHi: string,
];

const DOCTOR_TUPLES: ReadonlyArray<DoctorTuple> = [
  ["doc_01", "DMC", "DMC-48219", "Dr. Ananya Sharma", "डॉ. अनन्या शर्मा", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM (Cardiology)"], 2014, "VERIFIED", "fac_aiims_del", "Senior Consultant", "वरिष्ठ परामर्शदाता"],
  ["doc_02", "DMC", "DMC-51904", "Dr. Rajeshwar Kulkarni", "डॉ. राजेश्वर कुलकर्णी", "Emergency Medicine", "आपातकालीन चिकित्सा", ["MBBS", "MD (Emergency Med)"], 2016, "VERIFIED", "fac_safdarjung", "Additional Professor", "अतिरिक्त प्रोफेसर"],
  ["doc_03", "DMC", "DMC-39112", "Dr. Farhan Siddiqui", "डॉ. फरहान सिद्दीकी", "Paediatrics", "बाल रोग", ["MBBS", "MD (Paediatrics)"], 2011, "VERIFIED", "fac_lnjp_del", "Senior Resident Specialist", "वरिष्ठ बाल रोग विशेषज्ञ"],
  ["doc_04", "DMC", "DMC-62410", "Dr. Meenakshi Verma", "डॉ. मीनाक्षी वर्मा", "Obstetrics & Gynaecology", "प्रसूति एवं स्त्री रोग", ["MBBS", "MS (OBG)"], 2018, "VERIFIED", "fac_rml_del", "Consultant", "परामर्शदाता"],
  ["doc_05", "DMC", "DMC-44780", "Dr. Vikramjit Singh", "डॉ. विक्रमजीत सिंह", "Nephrology", "गुर्दा रोग", ["MBBS", "MD", "DM (Nephrology)"], 2012, "VERIFIED", "fac_max_saket", "Principal Consultant", "प्रमुख परामर्शदाता"],
  ["doc_06", "BMC", "BMC-28419", "Dr. Ashok Kumar Jha", "डॉ. अशोक कुमार झा", "General Medicine", "सामान्य चिकित्सा", ["MBBS", "MD (Medicine)"], 2008, "VERIFIED", "fac_aiims_pat", "Professor & HoD", "प्रोफेसर एवं विभागाध्यक्ष"],
  ["doc_07", "BMC", "BMC-33108", "Dr. Sunita Kumari", "डॉ. सुनीता कुमारी", "Obstetrics & Gynaecology", "प्रसूति एवं स्त्री रोग", ["MBBS", "MS (OBG)"], 2013, "VERIFIED", "fac_pmch_pat", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_08", "BMC", "BMC-41092", "Dr. Md. Tariq Anwar", "डॉ. मो. तारिक अनवर", "Paediatrics", "बाल रोग", ["MBBS", "DCH", "MD"], 2017, "VERIFIED", "fac_igims_pat", "Assistant Professor", "सहायक प्रोफेसर"],
  ["doc_09", "MMC", "MMC-74512", "Dr. Priya Deshmukh", "डॉ. प्रिया देशमुख", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM (Cardiology)"], 2010, "VERIFIED", "fac_kem_mum", "Professor", "प्रोफेसर"],
  ["doc_10", "MMC", "MMC-68104", "Dr. Sameer Joshi", "डॉ. समीर जोशी", "Oncology", "कैंसर रोग", ["MBBS", "MS", "MCh (Surg Onc)"], 2009, "VERIFIED", "fac_tmh_mum", "Senior Surgical Oncologist", "वरिष्ठ सर्जिकल ऑन्कोलॉजिस्ट"],
  ["doc_11", "MMC", "MMC-82914", "Dr. Neha Patil", "डॉ. नेहा पाटिल", "Emergency Medicine", "आपातकालीन चिकित्सा", ["MBBS", "MD"], 2019, "VERIFIED", "fac_sion_mum", "Attending Consultant", "परामर्शदाता"],
  ["doc_12", "MMC", "MMC-59301", "Dr. Arvind Gokhale", "डॉ. अरविंद गोखले", "Orthopaedics", "हड्डी रोग", ["MBBS", "MS (Ortho)"], 2007, "VERIFIED", "fac_sassoon_pune", "Unit Head", "यूनिट प्रमुख"],
  ["doc_13", "MMC", "MMC-90455", "Dr. Rohan Gaikwad", "डॉ. रोहन गायकवाड़", "General Medicine", "सामान्य चिकित्सा", ["MBBS", "MD"], 2021, "PENDING", "fac_aiims_ngp", "Junior Consultant", "कनिष्ठ परामर्शदाता"],
  ["doc_14", "KMC", "KMC-91204", "Dr. Kavitha Rao", "डॉ. कविता राव", "Neurology", "स्नायु रोग", ["MBBS", "MD", "DM (Neurology)"], 2011, "VERIFIED", "fac_nimhans_blr", "Additional Professor", "अतिरिक्त प्रोफेसर"],
  ["doc_15", "KMC", "KMC-84509", "Dr. Harish Shetty", "डॉ. हरीश शेट्टी", "Psychiatry", "मानसिक रोग", ["MBBS", "MD (Psychiatry)"], 2010, "VERIFIED", "fac_nimhans_blr", "Senior Consultant", "वरिष्ठ परामर्शदाता"],
  ["doc_16", "KMC", "KMC-77213", "Dr. Siddharth Hegde", "डॉ. सिद्धार्थ हेगड़े", "Cardiology", "हृदय रोग", ["MBBS", "MS", "MCh (CTVS)"], 2009, "VERIFIED", "fac_nh_blr", "Lead Cardiac Surgeon", "प्रमुख हृदय शल्य चिकित्सक"],
  ["doc_17", "KMC", "KMC-103441", "Dr. Deepa Murthy", "डॉ. दीपा मूर्ति", "Nephrology", "गुर्दा रोग", ["MBBS", "MD", "DM"], 2015, "VERIFIED", "fac_victoria_blr", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_18", "TNMC", "TNMC-96412", "Dr. Karthikeyan Natarajan", "डॉ. कार्तिकेयन नटराजन", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM"], 2012, "VERIFIED", "fac_cmc_vlr", "Professor & Unit Chief", "प्रोफेसर एवं यूनिट प्रमुख"],
  ["doc_19", "TNMC", "TNMC-102884", "Dr. Lakshmi Subramanian", "डॉ. लक्ष्मी सुब्रमण्यम", "Paediatrics", "बाल रोग", ["MBBS", "MD (Paediatrics)"], 2014, "VERIFIED", "fac_ich_che", "Senior Consultant", "वरिष्ठ परामर्शदाता"],
  ["doc_20", "TNMC", "TNMC-88120", "Dr. Senthil Kumar", "डॉ. सेंथिल कुमार", "Orthopaedics", "हड्डी रोग", ["MBBS", "MS (Ortho)"], 2008, "VERIFIED", "fac_rgggh_che", "Professor", "प्रोफेसर"],
  ["doc_21", "TNMC", "TNMC-118205", "Dr. Revathi Balaji", "डॉ. रेवती बालाजी", "Oncology", "कैंसर रोग", ["MBBS", "MD (Radiotherapy)"], 2016, "VERIFIED", "fac_apollo_che", "Consultant", "परामर्शदाता"],
  ["doc_22", "TNMC", "TNMC-129044", "Dr. Prabhu Dhanaraj", "डॉ. प्रभु धनराज", "General Medicine", "सामान्य चिकित्सा", ["MBBS"], 2020, "SUSPENDED", "fac_grh_mdu", "Medical Officer", "चिकित्सा अधिकारी"],
  ["doc_23", "UPMC", "UPMC-58201", "Dr. Alok Tripathi", "डॉ. आलोक त्रिपाठी", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM"], 2011, "VERIFIED", "fac_kgmu_lko", "Professor", "प्रोफेसर"],
  ["doc_24", "UPMC", "UPMC-64319", "Dr. Shalini Srivastava", "डॉ. शालिनी श्रीवास्तव", "Nephrology", "गुर्दा रोग", ["MBBS", "MD", "DM (Nephro)"], 2013, "VERIFIED", "fac_sgpgi_lko", "Additional Professor", "अतिरिक्त प्रोफेसर"],
  ["doc_25", "UPMC", "UPMC-71908", "Dr. Vivek Mishra", "डॉ. विवेक मिश्रा", "Emergency Medicine", "आपातकालीन चिकित्सा", ["MBBS", "MS (General)"], 2015, "VERIFIED", "fac_bhu_vns", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_26", "UPMC", "UPMC-88412", "Dr. Ruchi Pandey", "डॉ. रुचि पांडे", "Paediatrics", "बाल रोग", ["MBBS", "MD"], 2018, "VERIFIED", "fac_aiims_gkp", "Assistant Professor", "सहायक प्रोफेसर"],
  ["doc_27", "WBMC", "WBMC-66120", "Dr. Subir Chatterjee", "डॉ. सुबीर चटर्जी", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM"], 2007, "VERIFIED", "fac_sskm_kol", "Senior Professor", "वरिष्ठ प्रोफेसर"],
  ["doc_28", "WBMC", "WBMC-73419", "Dr. Rituparna Sen", "डॉ. ऋतुपर्णा सेन", "Obstetrics & Gynaecology", "प्रसूति एवं स्त्री रोग", ["MBBS", "MS (OBG)"], 2014, "VERIFIED", "fac_mch_kol", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_29", "WBMC", "WBMC-89103", "Dr. Debashish Roy", "डॉ. देबाशीष रॉय", "Neurology", "स्नायु रोग", ["MBBS", "MD", "DM"], 2017, "VERIFIED", "fac_aiims_kly", "Assistant Professor", "सहायक प्रोफेसर"],
  ["doc_30", "GMC", "GMC-44102", "Dr. Parth Patel", "डॉ. पार्थ पटेल", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM"], 2012, "VERIFIED", "fac_unmehta_ahm", "Senior Cardiologist", "वरिष्ठ हृदय रोग विशेषज्ञ"],
  ["doc_31", "GMC", "GMC-52980", "Dr. Bhavna Desai", "डॉ. भावना देसाई", "Paediatrics", "बाल रोग", ["MBBS", "MD"], 2015, "VERIFIED", "fac_civil_ahm", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_32", "GMC", "GMC-60114", "Dr. Jigar Shah", "डॉ. जिगर शाह", "General Medicine", "सामान्य चिकित्सा", ["MBBS", "MD"], 2019, "PENDING", "fac_aiims_rjt", "Senior Resident", "वरिष्ठ रेजिडेंट"],
  ["doc_33", "RMC", "RMC-39011", "Dr. Mahendra Rathore", "डॉ. महेंद्र राठौड़", "Orthopaedics", "हड्डी रोग", ["MBBS", "MS (Ortho)"], 2009, "VERIFIED", "fac_sms_jpr", "Professor", "प्रोफेसर"],
  ["doc_34", "RMC", "RMC-47281", "Dr. Pooja Gehlot", "डॉ. पूजा गहलोत", "Emergency Medicine", "आपातकालीन चिकित्सा", ["MBBS", "MD"], 2016, "VERIFIED", "fac_aiims_jdh", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_35", "TCMC", "TCMC-49112", "Dr. Sreedevi Nair", "डॉ. श्रीदेवी नायर", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM"], 2010, "VERIFIED", "fac_sctimst_tvm", "Senior Consultant", "वरिष्ठ परामर्शदाता"],
  ["doc_36", "TCMC", "TCMC-58204", "Dr. Arun Kurian", "डॉ. अरुण कुरियन", "General Medicine", "सामान्य चिकित्सा", ["MBBS", "MD"], 2013, "VERIFIED", "fac_gh_ekm", "Consultant Physician", "परामर्शदाता चिकित्सक"],
  ["doc_37", "TCMC", "TCMC-63881", "Dr. Fathima Beevi", "डॉ. फातिमा बीवी", "Obstetrics & Gynaecology", "प्रसूति एवं स्त्री रोग", ["MBBS", "DGO", "MS"], 2016, "VERIFIED", "fac_igh_kvt", "Island Medical Officer", "चिकित्सा अधिकारी"],
  ["doc_38", "TSMC", "TSMC-71209", "Dr. Srinivas Reddy", "डॉ. श्रीनिवास रेड्डी", "Nephrology", "गुर्दा रोग", ["MBBS", "MD", "DM"], 2011, "VERIFIED", "fac_nims_hyd", "Professor", "प्रोफेसर"],
  ["doc_39", "TSMC", "TSMC-80114", "Dr. Ayesha Fatima", "डॉ. आयशा फातिमा", "Paediatrics", "बाल रोग", ["MBBS", "MD"], 2017, "VERIFIED", "fac_gandhi_hyd", "Assistant Professor", "सहायक प्रोफेसर"],
  ["doc_40", "PMC", "PMC-44910", "Dr. Gurpreet Kaur", "डॉ. गुरप्रीत कौर", "Obstetrics & Gynaecology", "प्रसूति एवं स्त्री रोग", ["MBBS", "MS"], 2012, "VERIFIED", "fac_pgimer_chd", "Professor", "प्रोफेसर"],
  ["doc_41", "PMC", "PMC-51302", "Dr. Harpreet Gill", "डॉ. हरप्रीत गिल", "Emergency Medicine", "आपातकालीन चिकित्सा", ["MBBS", "MD"], 2016, "VERIFIED", "fac_aiims_bti", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_42", "OCMR", "OCMR-29104", "Dr. Biswajit Mohanty", "डॉ. बिस्वजीत मोहंती", "General Medicine", "सामान्य चिकित्सा", ["MBBS", "MD"], 2013, "VERIFIED", "fac_aiims_bbs", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_43", "OCMR", "OCMR-34822", "Dr. Sasmita Panda", "डॉ. सस्मिता पांडा", "Paediatrics", "बाल रोग", ["MBBS", "MD"], 2017, "VERIFIED", "fac_svpgip_ctc", "Consultant Paediatrician", "बाल रोग विशेषज्ञ"],
  ["doc_44", "AMC", "AMC-19804", "Dr. Bhaskarjyoti Das", "डॉ. भास्करज्योति दास", "Emergency Medicine", "आपातकालीन चिकित्सा", ["MBBS", "MD"], 2014, "VERIFIED", "fac_gmch_ghy", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_45", "AMC", "AMC-22419", "Dr. Mitali Baruah", "डॉ. मिताली बरुआ", "General Medicine", "सामान्य चिकित्सा", ["MBBS", "MD"], 2018, "PENDING", "fac_aiims_ghy", "Assistant Professor", "सहायक प्रोफेसर"],
  ["doc_46", "MPMC", "MPMC-38901", "Dr. Devendra Saxena", "डॉ. देवेंद्र सक्सेना", "Cardiology", "हृदय रोग", ["MBBS", "MD", "DM"], 2011, "VERIFIED", "fac_aiims_bpl", "Additional Professor", "अतिरिक्त प्रोफेसर"],
  ["doc_47", "APMC", "APMC-66210", "Dr. Madhavi Latha", "डॉ. माधवी लता", "Obstetrics & Gynaecology", "प्रसूति एवं स्त्री रोग", ["MBBS", "MS"], 2014, "VERIFIED", "fac_kgh_vsp", "Consultant", "परामर्शदाता"],
  ["doc_48", "JKMC", "JKMC-18204", "Dr. Tariq Ahmad Dar", "डॉ. तारिक अहमद डार", "General Medicine", "सामान्य चिकित्सा", ["MBBS", "MD"], 2013, "VERIFIED", "fac_skims_sgr", "Associate Professor", "सह-प्रोफेसर"],
  ["doc_49", "NMC", "NMC-20190841", "Dr. Tenzin Norbu", "डॉ. तेनज़िन नोरबू", "Emergency Medicine", "आपातकालीन चिकित्सा", ["MBBS", "MD"], 2019, "VERIFIED", "fac_snm_leh", "Senior Medical Officer", "वरिष्ठ चिकित्सा अधिकारी"],
  ["doc_50", "NMC", "NMC-20170412", "Dr. Pankaj Verma", "डॉ. पंकज वर्मा", "General Medicine", "सामान्य चिकित्सा", ["MBBS"], 2017, "SUSPENDED", "fac_gbpant_ixz", "Medical Officer", "चिकित्सा अधिकारी"],
];

function buildDoctors(facilities: SeedFacility[]): SeedDoctor[] {
  const byId = new Map(facilities.map((f) => [f.id, f]));
  const verifiedIso = new Date(Date.now() - 1000 * 60 * 60 * 24 * 3).toISOString();

  return DOCTOR_TUPLES.map((d) => {
    const [
      id,
      councilCode,
      registrationNumber,
      fullName,
      fullNameHi,
      specialty,
      specialtyHi,
      qualifications,
      registrationYear,
      verificationStatus,
      facilityId,
      roleEn,
      roleHi,
    ] = d;
    const fac = byId.get(facilityId) ?? null;
    const council = COUNCIL_MAP[councilCode] ?? COUNCIL_MAP.NMC!;

    return {
      id,
      registrationNumber,
      councilCode,
      councilNameEn: council.en,
      councilNameHi: council.hi,
      hprIdPublic:
        verificationStatus === "VERIFIED"
          ? `HPR-${councilCode}-${registrationNumber.slice(-4)}`
          : null,
      fullName,
      fullNameHi,
      specialty,
      specialtyHi,
      qualifications: [...qualifications],
      registrationYear,
      verificationStatus,
      city: fac?.city ?? "New Delhi",
      district: fac?.district ?? "New Delhi",
      state: fac?.state ?? "Delhi",
      facilityId: fac?.id ?? null,
      roleEn,
      roleHi,
      source: "NMC_IMR_SYNC",
      lastVerifiedAt: verificationStatus === "VERIFIED" ? verifiedIso : null,
    };
  });
}

interface DistrictCentroid {
  stateNameEn: string;
  districtEn: string;
  districtHi: string;
  lat: number;
  lng: number;
}

function buildDistrictCentroids(): DistrictCentroid[] {
  const out: DistrictCentroid[] = [];
  for (const st of INDIA_STATES_AND_UTS) {
    for (const dist of st.districts) {
      out.push({
        stateNameEn: st.nameEn,
        districtEn: dist.nameEn,
        districtHi: dist.nameHi,
        lat: dist.lat,
        lng: dist.lng,
      });
    }
  }
  return out;
}

function findNearestDistrict(
  lat: number,
  lng: number,
  centroids: ReadonlyArray<DistrictCentroid>,
  islandOnly: boolean,
): DistrictCentroid {
  let best = centroids[0]!;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const c of centroids) {
    const cIsIsland = isIslandTerritoryState(c.stateNameEn);
    if (islandOnly !== cIsIsland) continue;
    const dLat = lat - c.lat;
    const dLng = lng - c.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      best = c;
    }
  }
  return best;
}

function buildMapGridCells(
  facilities: SeedFacility[],
  bloodCentres: SeedBloodCentre[],
): SeedMapGridCell[] {
  const centroids = buildDistrictCentroids();
  const cellMap = new Map<string, SeedMapGridCell>();

  const districtHiByKey = new Map<string, string>();
  for (const c of centroids) {
    districtHiByKey.set(`${c.stateNameEn}|${c.districtEn}`, c.districtHi);
  }

  const upsertEmptyCell = (
    lat: number,
    lng: number,
    forceState?: string,
    forceDistrict?: string,
    forceDistrictHi?: string,
    islandHint?: boolean,
  ): SeedMapGridCell | null => {
    const g = coordToCell(lat, lng);
    if (!isWithinIndiaBounds(g.centerLat, g.centerLng)) return null;

    const existing = cellMap.get(g.cellId);
    if (existing) return existing;

    const isIsland =
      islandHint ?? (forceState ? isIslandTerritoryState(forceState) : false);
    const nearest = findNearestDistrict(g.centerLat, g.centerLng, centroids, isIsland);

    const cell: SeedMapGridCell = {
      cellId: g.cellId,
      latIdx: g.latIdx,
      lngIdx: g.lngIdx,
      centerLat: g.centerLat,
      centerLng: g.centerLng,
      primaryState: forceState ?? nearest.stateNameEn,
      primaryDistrict: forceDistrict ?? nearest.districtEn,
      primaryDistrictHi:
        forceDistrictHi ??
        (forceState && forceDistrict
          ? districtHiByKey.get(`${forceState}|${forceDistrict}`)
          : undefined) ??
        nearest.districtHi,
      facilityCount: 0,
      verifiedCount: 0,
      emergencyCount: 0,
      bloodBankCount: 0,
      icuCount: 0,
      deliveryCount: 0,
      pediatricsCount: 0,
      dialysisCount: 0,
      isIsland,
    };
    cellMap.set(g.cellId, cell);
    return cell;
  };

  // 1. Generate dense ~1,800 India mainland dot-matrix grid cells snapped via coordToCell
  // Step ~0.39 deg lat (~43 km) x ~0.39 deg lng scaled by cos(lat) gives ~1,780-1,820 unique g25 cells
  const stepLat = 0.39;
  for (let lat = 8.08; lat <= 37.1; lat += stepLat) {
    const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.25);
    const stepLng = stepLat / cosLat;
    for (let lng = 68.2; lng <= 97.4; lng += stepLng) {
      if (isPointInPolygon(lat, lng, INDIA_MAINLAND_POLYGON)) {
        upsertEmptyCell(lat, lng, undefined, undefined, undefined, false);
      }
    }
  }

  // 2. Include Lakshadweep & Andaman & Nicobar island chain dots
  for (const dot of LAKSHADWEEP_DOTS) {
    upsertEmptyCell(dot.lat, dot.lng, "Lakshadweep", dot.labelEn, dot.labelHi, true);
  }
  for (const dot of ANDAMAN_NICOBAR_DOTS) {
    upsertEmptyCell(
      dot.lat,
      dot.lng,
      "Andaman and Nicobar Islands",
      dot.labelEn,
      dot.labelHi,
      true,
    );
  }

  // 3. Merge actual facility counts into exact coordToCell buckets
  const cellPrimaryCounts = new Map<string, Map<string, number>>();

  for (const fac of facilities) {
    const cell = upsertEmptyCell(
      fac.latitude,
      fac.longitude,
      fac.state,
      fac.district,
      districtHiByKey.get(`${fac.state}|${fac.district}`),
      isIslandTerritoryState(fac.state),
    );
    if (!cell) continue;

    cell.facilityCount += 1;
    if (fac.isVerified) cell.verifiedCount += 1;
    if (fac.hasEmergency) cell.emergencyCount += 1;
    if (fac.hasBloodBank) cell.bloodBankCount += 1;
    if (fac.hasIcu) cell.icuCount += 1;
    if (fac.hasDelivery) cell.deliveryCount += 1;
    if (fac.hasPediatrics) cell.pediatricsCount += 1;
    if (fac.hasDialysis) cell.dialysisCount += 1;

    // Track dominant district for this cell
    let distVotes = cellPrimaryCounts.get(cell.cellId);
    if (!distVotes) {
      distVotes = new Map<string, number>();
      cellPrimaryCounts.set(cell.cellId, distVotes);
    }
    const key = `${fac.state}|${fac.district}`;
    distVotes.set(key, (distVotes.get(key) ?? 0) + 1);
  }

  // 4. Add standalone blood centres (where facilityId === null) to bloodBankCount
  for (const bc of bloodCentres) {
    if (bc.facilityId !== null) continue;
    const cell = upsertEmptyCell(
      bc.latitude,
      bc.longitude,
      bc.state,
      bc.district,
      districtHiByKey.get(`${bc.state}|${bc.district}`),
      isIslandTerritoryState(bc.state),
    );
    if (!cell) continue;
    cell.bloodBankCount += 1;
  }

  // 5. Assign winning primaryState/primaryDistrict for populated cells
  for (const [cellId, distVotes] of cellPrimaryCounts.entries()) {
    const cell = cellMap.get(cellId);
    if (!cell) continue;
    let bestKey: string | null = null;
    let bestCount = -1;
    for (const [key, count] of distVotes.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestKey = key;
      }
    }
    if (bestKey) {
      const [st = cell.primaryState, dist = cell.primaryDistrict] = bestKey.split("|");
      cell.primaryState = st;
      cell.primaryDistrict = dist;
      cell.primaryDistrictHi =
        districtHiByKey.get(bestKey) ?? cell.primaryDistrictHi;
      cell.isIsland = isIslandTerritoryState(st);
    }
  }

  // Sort deterministically by latIdx, lngIdx
  return Array.from(cellMap.values()).sort(
    (a, b) => a.latIdx - b.latIdx || a.lngIdx - b.lngIdx,
  );
}

let cachedStaticBase: {
  facilities: SeedFacility[];
  bloodCentres: SeedBloodCentre[];
  doctors: SeedDoctor[];
  mapGridCells: SeedMapGridCell[];
} | null = null;

/**
 * Returns the complete national CareDarwaza seed dataset covering all 28 states
 * and 8 UTs (36 total). Static geometry/entity lists are memoized for fast API
 * demo fallbacks, while blood stock freshness timestamps stay relative to now.
 */
export function getNationalSeedDataset(): NationalSeedDataset {
  if (!cachedStaticBase) {
    const facilities = buildFacilities();
    const bloodCentres = buildBloodCentres(facilities);
    const doctors = buildDoctors(facilities);
    const mapGridCells = buildMapGridCells(facilities, bloodCentres);
    cachedStaticBase = { facilities, bloodCentres, doctors, mapGridCells };
  }

  const bloodStocks = buildBloodStocks(cachedStaticBase.bloodCentres);

  return {
    facilities: cachedStaticBase.facilities,
    bloodCentres: cachedStaticBase.bloodCentres,
    bloodStocks,
    doctors: cachedStaticBase.doctors,
    mapGridCells: cachedStaticBase.mapGridCells,
  };
}
