import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Buffer } from "node:buffer";
import { createHash, timingSafeEqual } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { createClient } from "npm:@supabase/supabase-js@2";
import postgres from "npm:postgres@3";

type EventCategory =
  | "conflict"
  | "diplomacy"
  | "economy_trade"
  | "energy_resource"
  | "election"
  | "security"
  | "governance"
  | "disaster"
  | "humanitarian";

interface NormalizedFeedItem {
  externalId: string;
  externalItemId: string;
  title: string;
  summary: string;
  originalUrl: string;
  publisherDomain: string;
  language: string | null;
  occurredAt: Date;
  publishedAt: Date;
  fetchedAt: Date;
  lat: number | null;
  lng: number | null;
  locationName: string | null;
  locationPrecision: "exact" | "city" | "region" | "country" | null;
  category: EventCategory;
  epistemicStatus: "verified_fact" | "unverified_report" | "corroborated_report";
  countryIso3s: string[];
}

interface SourceSeedRecord {
  name: string;
  organization: string;
  base_url: string;
  license_type: string;
  attribution_text: string;
  reliability_tier: "primary_official" | "news_aggregator" | "multilateral";
}

const GDELT_LAST_UPDATE_URL =
  "https://data.gdeltproject.org/gdeltv2/lastupdate.txt";
const UN_NEWS_RSS_URL =
  "https://news.un.org/feed/subscribe/en/news/all/rss.xml";

const GDELT_V2_SOURCE: SourceSeedRecord = {
  name: "GDELT Project v2 Events",
  organization: "The GDELT Project",
  base_url: "https://data.gdeltproject.org/gdeltv2/lastupdate.txt",
  license_type: "Open Data (Attribution)",
  attribution_text:
    "Automated geolocated event stream from The GDELT Project v2 15-minute export feed. Single-source media items require corroboration.",
  reliability_tier: "news_aggregator",
};

const UN_NEWS_SOURCE: SourceSeedRecord = {
  name: "UN News",
  organization: "United Nations",
  base_url: "https://news.un.org/feed/subscribe/en/news/all/rss.xml",
  license_type: "UN Open Data / Attribution",
  attribution_text:
    "Official United Nations News dispatches preserving original UN story links and publication timestamps.",
  reliability_tier: "multilateral",
};

const USGS_SOURCE: SourceSeedRecord = {
  name: "USGS Earthquake Hazards",
  organization: "U.S. Geological Survey",
  base_url:
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson",
  license_type: "Public Domain",
  attribution_text:
    "Official real-time M4.5+ seismic event feed from the U.S. Geological Survey Earthquake Hazards Program.",
  reliability_tier: "primary_official",
};

const NASA_EONET_SOURCE: SourceSeedRecord = {
  name: "NASA EONET",
  organization: "NASA Earth Observatory",
  base_url: "https://eonet.gsfc.nasa.gov/api/v3/events",
  license_type: "Public Domain / Open Data",
  attribution_text:
    "Official NASA Earth Observatory Natural Event Tracker (EONET v3) telemetry for severe storms, volcanoes, and major wildfires.",
  reliability_tier: "primary_official",
};

const GDACS_SOURCE: SourceSeedRecord = {
  name: "GDACS Alerts",
  organization: "United Nations & European Commission (GDACS)",
  base_url: "https://www.gdacs.org/xml/rss.xml",
  license_type: "Public Domain",
  attribution_text:
    "Joint UN & European Commission Global Disaster Alert and Coordination System (GDACS) humanitarian impact notifications.",
  reliability_tier: "multilateral",
};

const CAMEO_ROOT_MAP: Record<
  string,
  { category: EventCategory; label: string }
> = {
  "03": { category: "diplomacy", label: "Express intent to cooperate" },
  "04": { category: "diplomacy", label: "Diplomatic consultation" },
  "05": { category: "diplomacy", label: "Diplomatic cooperation" },
  "06": { category: "economy_trade", label: "Material cooperation" },
  "07": { category: "diplomacy", label: "Humanitarian or state aid" },
  "08": { category: "governance", label: "Institutional concession" },
  "09": { category: "governance", label: "Investigation / inquiry" },
  "10": { category: "governance", label: "Official demand" },
  "11": { category: "governance", label: "Official criticism / disapproval" },
  "12": { category: "diplomacy", label: "Policy / proposal rejection" },
  "13": { category: "security", label: "Strategic warning / threat" },
  "14": { category: "governance", label: "Public protest / demonstration" },
  "15": { category: "security", label: "Military force posture" },
  "16": { category: "diplomacy", label: "Diplomatic relations reduced" },
  "17": { category: "economy_trade", label: "Coercive measure / restriction" },
  "18": { category: "conflict", label: "Armed assault" },
  "19": { category: "conflict", label: "Armed clash / military engagement" },
  "20": { category: "conflict", label: "Severe mass violence" },
};

const CURATED_COUNTRY_ALIASES: Record<string, string[]> = {
  USA: ["United States", "U.S.", "U.S.A."],
  GBR: ["United Kingdom", "U.K.", "Britain", "British"],
  COD: ["DR Congo", "Democratic Republic of the Congo", "D.R.C."],
  COG: ["Republic of the Congo", "Congo-Brazzaville"],
  RUS: ["Russia", "Russian"],
  CHN: ["China", "Chinese", "Beijing"],
  IND: ["India", "Indian"],
  PAK: ["Pakistan", "Pakistani"],
  UKR: ["Ukraine", "Ukrainian"],
  ISR: ["Israel", "Israeli"],
  PSE: ["Palestine", "Palestinian", "Gaza"],
  IRN: ["Iran", "Iranian", "Tehran"],
  TUR: ["Turkey", "Türkiye", "Turkish"],
  SAU: ["Saudi Arabia", "Saudi"],
  ARE: ["United Arab Emirates", "UAE"],
  PRK: ["North Korea", "Pyongyang"],
  KOR: ["South Korea", "Seoul"],
  TWN: ["Taiwan", "Taiwanese"],
  FRA: ["France", "French"],
  DEU: ["Germany", "German"],
  JPN: ["Japan", "Japanese"],
  BRA: ["Brazil", "Brazilian"],
  EGY: ["Egypt", "Egyptian"],
  SYR: ["Syria", "Syrian"],
  SDN: ["Sudan", "Sudanese"],
  MMR: ["Myanmar", "Burma"],
  VEN: ["Venezuela", "Venezuelan"],
  MEX: ["Mexico", "Mexican"],
  CAN: ["Canada", "Canadian"],
  AUS: ["Australia", "Australian"],
  ZAF: ["South Africa", "South African"],
};

const TRACKING_PARAM_PREFIXES = [
  "utm_",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
];

const NON_GEOPOLITICAL_URL_PATTERN =
  /\/(sports|nba|nfl|mlb|nhl|soccer|football|comics|food-drink|recipes|vacations|lifestyle|entertainment|celebrity|horoscope|obituaries)\/|(missing-man|nightclub|car-crash|fatal-crash|robbery|homicide|murder-trial|lottery-winner|tightrope|clint-eastwood|halfway-house|handgun-ban|chatgpt-claims|sci-fi-books|jacky-liang|hate-crime|sheriff-pleads|assisted-suicide)/i;

const NON_GEOPOLITICAL_TITLE_PATTERN =
  /\b(bank fraud|paper leak|service charges|winter tourism|sesame seeds|recalled over|pilgrimage|couple held in|celebrity|horoscope|tightrope|sci-fi|handgun ban|therapist|halfway house|hate crime|sheriff pleads|assisted suicide)\b/i;

const GEOPOLITICAL_URL_HINT_PATTERN =
  /(diplom|treaty|summit|sanction|tariff|trade|election|parliament|president|minister|ceasefire|war-crime|shelling|military|border|nato|un-|united-nations|g20|brics|asean|security|conflict|nuclear|energy|oil|lng|pipeline|crisis|refugee|humanitarian|protest|coup|rail-link|rare-earth|chip-curb|export|visa|defence|defense)/i;

const CATEGORY_RULES: Array<{ category: EventCategory; pattern: RegExp }> = [
  {
    category: "election",
    pattern:
      /\b(election|elections|ballot|referendum|runoff|polling|voter|voters|votes in presidential|presidential vote|parliamentary vote)\b/i,
  },
  {
    category: "conflict",
    pattern:
      /\b(airstrike|airstrikes|air strike|ceasefire|artillery|shelling|clashes|troops|offensive|missile|drone strike|invasion|insurgent|fighting|bombardment|killed in|set ablaze)\b/i,
  },
  {
    category: "energy_resource",
    pattern:
      /\b(pipeline|opec|crude oil|natural gas|lng|nuclear power|uranium|lithium|rare earth|critical minerals|refinery|energy corridor)\b/i,
  },
  {
    category: "economy_trade",
    pattern:
      /\b(tariff|tariffs|sanction|sanctions|trade deal|export controls|embargo|imf|world bank|supply chain|semiconductor|central bank)\b/i,
  },
  {
    category: "security",
    pattern:
      /\b(nato|defense pact|naval|maritime security|cyberattack|espionage|border security|terror|militant|peacekeeping|military drill)\b/i,
  },
  {
    category: "diplomacy",
    pattern:
      /\b(summit|treaty|bilateral|ambassador|foreign minister|envoy|diplomatic|peace talks|negotiations|accord|memorandum|backchannel|mediate|mediated|repatriation)\b/i,
  },
  {
    category: "humanitarian",
    pattern:
      /\b(humanitarian|refugees|displaced|famine|aid convoy|relief operation)\b/i,
  },
];

const HIGH_SIGNAL_PATTERN =
  /\b(airstrike|airstrikes|missile|missiles|bombardment|ceasefire|nuclear|war|invasion|sanction|sanctions|treaty|summit|chokepoint|strait of hormuz|red alert|orange alert|casualties|killed|military strike|troops|tariff|tariffs|coup|earthquake|tsunami|crisis)\b/i;

const MEDIUM_SIGNAL_PATTERN =
  /\b(bilateral|border|pipeline|opec|election|parliament|protest|diplomatic|refugees|displaced|defence|defense|maritime|trade deal)\b/i;

const CATEGORY_IMPACT_WEIGHT: Record<EventCategory, number> = {
  conflict: 32,
  disaster: 30,
  security: 25,
  humanitarian: 25,
  energy_resource: 24,
  economy_trade: 21,
  election: 20,
  diplomacy: 17,
  governance: 11,
};

const EPISTEMIC_RELIABILITY_WEIGHT: Record<
  "verified_fact" | "unverified_report" | "corroborated_report",
  number
> = {
  verified_fact: 24,
  corroborated_report: 19,
  unverified_report: 9,
};

function computeImportanceScore(params: {
  category: EventCategory;
  epistemicStatus: "verified_fact" | "unverified_report" | "corroborated_report";
  title: string;
  summary: string;
  countryCount: number;
  locationPrecision?: string | null;
}): number {
  let score =
    (CATEGORY_IMPACT_WEIGHT[params.category] ?? 12) +
    (EPISTEMIC_RELIABILITY_WEIGHT[params.epistemicStatus] ?? 9);

  if (params.countryCount >= 2) score += 14;
  else if (params.countryCount === 1) score += 4;

  if (params.locationPrecision === "exact" || params.locationPrecision === "city") {
    score += 6;
  } else if (params.locationPrecision === "region") {
    score += 4;
  } else if (params.locationPrecision === "country") {
    score += 2;
  }

  const text = `${params.title} ${params.summary.slice(0, 200)}`;
  const magMatch = /\bM\s*([5-9](?:\.\d+)?)\b/.exec(params.title);
  const mag = magMatch ? Number.parseFloat(magMatch[1]) : 0;

  if (mag >= 6.0 || HIGH_SIGNAL_PATTERN.test(text)) {
    score += 15;
  } else if (mag >= 5.0 || MEDIUM_SIGNAL_PATTERN.test(text)) {
    score += 7;
  }

  return Math.max(10, Math.min(99, Math.round(score)));
}

function truncateAtBoundary(text: string, maxLen = 280): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const sentenceEnd = slice.lastIndexOf(". ");
  if (sentenceEnd >= Math.floor(maxLen * 0.42)) {
    return slice.slice(0, sentenceEnd + 1);
  }
  const wordEnd = slice.lastIndexOf(" ");
  if (wordEnd >= Math.floor(maxLen * 0.5)) {
    return `${slice.slice(0, wordEnd).replace(/[,:;–—-]+$/, "")}...`;
  }
  return `${slice.slice(0, maxLen - 3)}...`;
}

const CITY_GAZETTEER: Array<{
  name: string;
  countryName: string;
  iso3: string;
  lat: number;
  lng: number;
  pattern: RegExp;
}> = (
  [
    ["Kyiv", "Ukraine", "UKR", 50.4501, 30.5234, "\\b(?:Kyiv|Kiev)\\b"],
    ["Kharkiv", "Ukraine", "UKR", 49.9935, 36.2304],
    ["Odesa", "Ukraine", "UKR", 46.4825, 30.7233, "\\b(?:Odesa|Odessa)\\b"],
    ["Moscow", "Russia", "RUS", 55.7558, 37.6173],
    ["Beirut", "Lebanon", "LBN", 33.8938, 35.5018],
    ["Gaza", "Palestine", "PSE", 31.5017, 34.4668, "\\b(?:Gaza|Gaza City|Rafah|Khan Younis)\\b"],
    ["Tel Aviv", "Israel", "ISR", 32.0853, 34.7818],
    ["Jerusalem", "Israel", "ISR", 31.7683, 35.2137],
    ["Damascus", "Syria", "SYR", 33.5138, 36.2765],
    ["Aleppo", "Syria", "SYR", 36.2021, 37.1343],
    ["Baghdad", "Iraq", "IRQ", 33.3152, 44.3661],
    ["Tehran", "Iran", "IRN", 35.6892, 51.389],
    ["Kabul", "Afghanistan", "AFG", 34.5553, 69.2075],
    ["Dhaka", "Bangladesh", "BGD", 23.8103, 90.4125],
    ["Benapole", "Bangladesh", "BGD", 23.048, 88.9077],
    ["Islamabad", "Pakistan", "PAK", 33.6844, 73.0479],
    ["Karachi", "Pakistan", "PAK", 24.8607, 67.0011],
    ["New Delhi", "India", "IND", 28.6139, 77.209, "\\b(?:New\\s+Delhi|Delhi)\\b"],
    ["Kolkata", "India", "IND", 22.5726, 88.3639],
    ["Mumbai", "India", "IND", 19.076, 72.8777],
    ["Bengaluru", "India", "IND", 12.9716, 77.5946, "\\b(?:Bengaluru|Bangalore)\\b"],
    ["Chennai", "India", "IND", 13.0827, 80.2707],
    ["Hyderabad", "India", "IND", 17.385, 78.4867],
    ["Pune", "India", "IND", 18.5204, 73.8567],
    ["Ahmedabad", "India", "IND", 23.0225, 72.5714],
    ["Jaipur", "India", "IND", 26.9124, 75.7873],
    ["Lucknow", "India", "IND", 26.8467, 80.9462],
    ["Srinagar", "India", "IND", 34.0837, 74.7973],
    ["Jammu", "India", "IND", 32.7266, 74.857],
    ["Guwahati", "India", "IND", 26.1445, 91.7362],
    ["Patna", "India", "IND", 25.5941, 85.1376],
    ["Bhopal", "India", "IND", 23.2599, 77.4126],
    ["Chandigarh", "India", "IND", 30.7333, 76.7794],
    ["Kochi", "India", "IND", 9.9312, 76.2673],
    ["Visakhapatnam", "India", "IND", 17.6868, 83.2185],
    ["Nagpur", "India", "IND", 21.1458, 79.0882],
    ["Beijing", "China", "CHN", 39.9042, 116.4074],
    ["Shanghai", "China", "CHN", 31.2304, 121.4737],
    ["Guangzhou", "China", "CHN", 23.1291, 113.2644],
    ["Shenzhen", "China", "CHN", 22.5431, 114.0579],
    ["Chengdu", "China", "CHN", 30.5728, 104.0668],
    ["Wuhan", "China", "CHN", 30.5928, 114.3055],
    ["Hong Kong", "China", "CHN", 22.3193, 114.1694],
    ["Chongqing", "China", "CHN", 29.563, 106.5516],
    ["St. Petersburg", "Russia", "RUS", 59.9343, 30.3351, "\\b(?:St\\.?|Saint)\\s+Petersburg\\b"],
    ["Vladivostok", "Russia", "RUS", 43.1155, 131.8855],
    ["Novosibirsk", "Russia", "RUS", 55.0084, 82.9357],
    ["Sochi", "Russia", "RUS", 43.6028, 39.7342],
    ["Taipei", "Taiwan", "TWN", 25.033, 121.5654],
    ["Tokyo", "Japan", "JPN", 35.6762, 139.6503],
    ["Seoul", "South Korea", "KOR", 37.5665, 126.978],
    ["Pyongyang", "North Korea", "PRK", 39.0392, 125.7625],
    ["Manila", "Philippines", "PHL", 14.5995, 120.9842],
    ["Bangkok", "Thailand", "THA", 13.7563, 100.5018],
    ["Yangon", "Myanmar", "MMR", 16.8409, 96.1735],
    ["Jakarta", "Indonesia", "IDN", -6.2088, 106.8456],
    ["Singapore", "Singapore", "SGP", 1.3521, 103.8198],
    ["Colombo", "Sri Lanka", "LKA", 6.9271, 79.8612],
    ["Kathmandu", "Nepal", "NPL", 27.7172, 85.324],
    ["Doha", "Qatar", "QAT", 25.2854, 51.531],
    ["Dubai", "United Arab Emirates", "ARE", 25.2048, 55.2708],
    ["Riyadh", "Saudi Arabia", "SAU", 24.7136, 46.6753],
    ["Kuwait City", "Kuwait", "KWT", 29.3759, 47.9774, "\\bKuwait(?:\\s+City)?\\b"],
    ["Sanaa", "Yemen", "YEM", 15.3694, 44.191],
    ["Cairo", "Egypt", "EGY", 30.0444, 31.2357],
    ["Khartoum", "Sudan", "SDN", 15.5007, 32.5599],
    ["Addis Ababa", "Ethiopia", "ETH", 9.032, 38.7469],
    ["Nairobi", "Kenya", "KEN", -1.2921, 36.8219],
    ["Mogadishu", "Somalia", "SOM", 2.0469, 45.3182],
    ["Lagos", "Nigeria", "NGA", 6.5244, 3.3792],
    ["Tripoli", "Libya", "LBY", 32.8872, 13.1913],
    ["Ankara", "Turkey", "TUR", 39.9334, 32.8597],
    ["Istanbul", "Turkey", "TUR", 41.0082, 28.9784],
    ["Athens", "Greece", "GRC", 37.9838, 23.7275],
    ["Belgrade", "Serbia", "SRB", 44.7866, 20.4489],
    ["Warsaw", "Poland", "POL", 52.2297, 21.0122],
    ["Berlin", "Germany", "DEU", 52.52, 13.405],
    ["Paris", "France", "FRA", 48.8566, 2.3522],
    ["Brussels", "Belgium", "BEL", 50.8503, 4.3517],
    ["Geneva", "Switzerland", "CHE", 46.2044, 6.1432],
    ["London", "United Kingdom", "GBR", 51.5072, -0.1276],
    ["Washington", "United States", "USA", 38.9072, -77.0369, "\\bWashington(?:,?\\s*D\\.?C\\.?)?\\b"],
    ["New York", "United States", "USA", 40.7128, -74.006],
    ["Chicago", "United States", "USA", 41.8781, -87.6298],
    ["Los Angeles", "United States", "USA", 34.0522, -118.2437],
    ["Houston", "United States", "USA", 29.7604, -95.3698],
    ["San Francisco", "United States", "USA", 37.7749, -122.4194],
    ["Seattle", "United States", "USA", 47.6062, -122.3321],
    ["Boston", "United States", "USA", 42.3601, -71.0589],
    ["Miami", "United States", "USA", 25.7617, -80.1918],
    ["Ottawa", "Canada", "CAN", 45.4215, -75.6972],
    ["Toronto", "Canada", "CAN", 43.6532, -79.3832],
    ["Vancouver", "Canada", "CAN", 49.2827, -123.1207],
    ["Montreal", "Canada", "CAN", 45.5017, -73.5673],
    ["Brasilia", "Brazil", "BRA", -15.7939, -47.8828, "\\bBras[ií]lia\\b"],
    ["Sao Paulo", "Brazil", "BRA", -23.5505, -46.6333, "\\bS[aã]o\\s+Paulo\\b"],
    ["Rio de Janeiro", "Brazil", "BRA", -22.9068, -43.1729],
    ["Canberra", "Australia", "AUS", -35.2809, 149.13],
    ["Sydney", "Australia", "AUS", -33.8688, 151.2093],
    ["Melbourne", "Australia", "AUS", -37.8136, 144.9631],
    ["Perth", "Australia", "AUS", -31.9505, 115.8605],
    ["Havana", "Cuba", "CUB", 23.1136, -82.3666],
    ["Caracas", "Venezuela", "VEN", 10.4806, -66.9036],
    ["Bogota", "Colombia", "COL", 4.711, -74.0721, "\\bBogot[aá]\\b"],
    ["Mexico City", "Mexico", "MEX", 19.4326, -99.1332],
  ] as Array<[string, string, string, number, number, string?]>
).map(([name, countryName, iso3, lat, lng, customPattern]) => ({
  name,
  countryName,
  iso3,
  lat,
  lng,
  pattern: new RegExp(
    customPattern ?? `\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
    "i"
  ),
}));

const REGION_GAZETTEER: Array<{
  name: string;
  countryName: string;
  iso3: string;
  lat: number;
  lng: number;
  pattern: RegExp;
}> = (
  [
    ["Maharashtra", "India", "IND", 19.7515, 75.7139],
    ["Karnataka", "India", "IND", 15.3173, 75.7139],
    ["Tamil Nadu", "India", "IND", 11.1271, 78.6569],
    ["Uttar Pradesh", "India", "IND", 26.8467, 80.9462],
    ["Gujarat", "India", "IND", 22.2587, 71.1924],
    ["West Bengal", "India", "IND", 22.9868, 87.855, "(?<!Bay\\s+of\\s+)\\b(?:West\\s+)?Bengal\\b"],
    ["Rajasthan", "India", "IND", 27.0238, 74.2179],
    ["Bihar", "India", "IND", 25.0961, 85.3131],
    ["Madhya Pradesh", "India", "IND", 22.9734, 78.6569],
    ["Odisha", "India", "IND", 20.9517, 85.0985, "\\b(?:Odisha|Orissa)\\b"],
    ["Kerala", "India", "IND", 10.8505, 76.2711],
    ["Telangana", "India", "IND", 18.1124, 79.0193],
    ["Andhra Pradesh", "India", "IND", 15.9129, 79.74],
    ["Assam", "India", "IND", 26.2006, 92.9376],
    ["Punjab", "India", "IND", 31.1471, 75.3412],
    ["Haryana", "India", "IND", 29.0588, 76.0856],
    ["Jharkhand", "India", "IND", 23.6102, 85.2799],
    ["Chhattisgarh", "India", "IND", 21.2787, 81.8661],
    ["Uttarakhand", "India", "IND", 30.0668, 79.0193],
    ["Himachal Pradesh", "India", "IND", 31.1048, 77.1734],
    ["Jammu and Kashmir", "India", "IND", 33.7782, 76.5762, "\\b(?:Jammu\\s*(?:&|and)\\s*Kashmir|Kashmir)\\b"],
    ["Ladakh", "India", "IND", 34.1526, 77.577],
    ["Manipur", "India", "IND", 24.6637, 93.9063],
    ["Tripura", "India", "IND", 23.9408, 91.9882],
    ["Meghalaya", "India", "IND", 25.467, 91.3662],
    ["Nagaland", "India", "IND", 26.1584, 94.5624],
    ["Mizoram", "India", "IND", 23.1645, 92.9376],
    ["Arunachal Pradesh", "India", "IND", 28.218, 94.7278],
    ["Sikkim", "India", "IND", 27.533, 88.5122],
    ["Goa", "India", "IND", 15.2993, 74.124],
    ["California", "United States", "USA", 36.7783, -119.4179],
    ["Texas", "United States", "USA", 31.9686, -99.9018],
    ["Florida", "United States", "USA", 27.6648, -81.5158],
    ["Illinois", "United States", "USA", 40.6331, -89.3985],
    ["Pennsylvania", "United States", "USA", 41.2033, -77.1945],
    ["Ohio", "United States", "USA", 40.4173, -82.9071],
    ["Michigan", "United States", "USA", 44.3148, -85.6024],
    ["Virginia", "United States", "USA", 37.4316, -78.6569],
    ["Arizona", "United States", "USA", 34.0489, -111.0937],
    ["Alaska", "United States", "USA", 64.2008, -149.4937],
    ["Hawaii", "United States", "USA", 19.8968, -155.5828],
    ["Guangdong", "China", "CHN", 23.379, 113.7633],
    ["Sichuan", "China", "CHN", 30.6517, 104.0759],
    ["Xinjiang", "China", "CHN", 41.1129, 85.2401],
    ["Tibet", "China", "CHN", 31.6927, 88.0924],
    ["Yunnan", "China", "CHN", 24.975, 101.487],
    ["Fujian", "China", "CHN", 26.0999, 119.2965],
    ["Zhejiang", "China", "CHN", 29.1416, 119.7889],
    ["Jiangsu", "China", "CHN", 32.9711, 119.455],
    ["Shandong", "China", "CHN", 36.3427, 118.1498],
    ["Siberia", "Russia", "RUS", 61.0137, 99.1967],
    ["Chechnya", "Russia", "RUS", 43.318, 45.6981],
    ["Dagestan", "Russia", "RUS", 42.9849, 47.5047],
    ["Tatarstan", "Russia", "RUS", 55.7961, 49.1064],
    ["Kamchatka", "Russia", "RUS", 56.1327, 159.5314],
    ["Ontario", "Canada", "CAN", 51.2538, -85.3232],
    ["Quebec", "Canada", "CAN", 52.9399, -73.5491, "\\bQu[eé]bec\\b"],
    ["British Columbia", "Canada", "CAN", 53.7267, -127.6476],
    ["Alberta", "Canada", "CAN", 53.9333, -116.5765],
    ["Amazonas", "Brazil", "BRA", -3.4168, -65.8561],
    ["Minas Gerais", "Brazil", "BRA", -18.5122, -44.555],
    ["Bahia", "Brazil", "BRA", -12.5797, -41.7007],
    ["New South Wales", "Australia", "AUS", -31.2532, 146.9211],
    ["Victoria", "Australia", "AUS", -37.4713, 144.7852],
    ["Queensland", "Australia", "AUS", -20.9176, 142.7028],
    ["Western Australia", "Australia", "AUS", -27.6728, 121.6283],
    ["Scotland", "United Kingdom", "GBR", 56.4907, -4.2026],
    ["Wales", "United Kingdom", "GBR", 52.1307, -3.7837],
    ["Northern Ireland", "United Kingdom", "GBR", 54.7877, -6.4923],
  ] as Array<[string, string, string, number, number, string?]>
).map(([name, countryName, iso3, lat, lng, customPattern]) => ({
  name,
  countryName,
  iso3,
  lat,
  lng,
  pattern: new RegExp(
    customPattern ?? `\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
    "i"
  ),
}));

const NATIONAL_HUB_COORDS: Record<string, { lat: number; lng: number }> = {
  IND: { lat: 28.6139, lng: 77.209 },
  USA: { lat: 38.9072, lng: -77.0369 },
  CHN: { lat: 39.9042, lng: 116.4074 },
  RUS: { lat: 55.7558, lng: 37.6173 },
  CAN: { lat: 45.4215, lng: -75.6972 },
  BRA: { lat: -15.7939, lng: -47.8828 },
  AUS: { lat: -35.2809, lng: 149.13 },
};

const ENTITY_TO_ISO3: Array<{ iso3: string; pattern: RegExp }> = [
  { iso3: "BGD", pattern: /\b(awami league|bgb|border guard bangladesh|bnp|sheikh hasina|yunus)\b/i },
  { iso3: "LBN", pattern: /\b(hezbollah|unifil)\b/i },
  { iso3: "PSE", pattern: /\b(hamas|gaza|west bank|palestinian)\b/i },
  { iso3: "ISR", pattern: /\b(netanyahu|eisenkot|idf|knesset|israeli)\b/i },
  { iso3: "IRQ", pattern: /\b(kataib hezbollah|iraqi)\b/i },
  { iso3: "AFG", pattern: /\b(taliban|afghan)\b/i },
  { iso3: "YEM", pattern: /\b(houthi|houthis)\b/i },
  { iso3: "RUS", pattern: /\b(kremlin|putin|moscow)\b/i },
  { iso3: "UKR", pattern: /\b(zelensky|zelenskyy|ukrainian)\b/i },
  { iso3: "TWN", pattern: /\b(taiwan|taipei|tsmc)\b/i },
  { iso3: "IND", pattern: /\b(modi|bjp|lok sabha)\b/i },
  { iso3: "USA", pattern: /\b(pentagon|white house|u\.s\.|united states|trump)\b/i },
];

function sanitizeLocationName(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/\?/g, "")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || null;
}

function identifyEntitiesAndCountries(
  text: string,
  matchers: Array<{ iso3: string; patterns: RegExp[] }>
): string[] {
  const found = new Set<string>(matchCountries(text, matchers));
  for (const city of CITY_GAZETTEER) {
    if (city.pattern.test(text)) found.add(city.iso3);
  }
  for (const region of REGION_GAZETTEER) {
    if (region.pattern.test(text)) found.add(region.iso3);
  }
  for (const ent of ENTITY_TO_ISO3) {
    if (ent.pattern.test(text)) found.add(ent.iso3);
  }
  return Array.from(found);
}

function hasPlaceEvidence(
  entry: { pattern: RegExp },
  title: string,
  leadDesc: string
): { matchedInTitle: boolean; matchedStrongInLead: boolean } {
  const matchedInTitle = entry.pattern.test(title);
  const datelineMatch = new RegExp(
    `^\\s*${entry.pattern.source}\\s*(?:\\[|,|\\(|:|—|-)`,
    "i"
  ).test(leadDesc);
  const prepMatch = new RegExp(
    `\\b(?:in|near|outside|to|at|from|of|across)\\s+${entry.pattern.source}`,
    "i"
  ).test(leadDesc);
  return {
    matchedInTitle,
    matchedStrongInLead: datelineMatch || prepMatch,
  };
}

function getNationalCoords(
  iso3: string,
  countryLookup: Map<string, { name: string; centroidLat: number; centroidLng: number }>
): { lat: number; lng: number; name: string } | null {
  const country = countryLookup.get(iso3);
  if (!country) return null;
  const hub = NATIONAL_HUB_COORDS[iso3];
  return {
    lat: hub ? hub.lat : country.centroidLat,
    lng: hub ? hub.lng : country.centroidLng,
    name: country.name,
  };
}

function resolveHeadlineGeography(params: {
  title: string;
  description: string;
  currentLat: number | null;
  currentLng: number | null;
  currentLocationName: string | null;
  currentPrecision: "exact" | "city" | "region" | "country" | null;
  currentCountryIso3s: string[];
  countryLookup: Map<string, { name: string; centroidLat: number; centroidLng: number }>;
  matchers: Array<{ iso3: string; patterns: RegExp[] }>;
}): {
  lat: number | null;
  lng: number | null;
  locationName: string | null;
  locationPrecision: "exact" | "city" | "region" | "country" | null;
  countryIso3s: string[];
  reanchored: boolean;
} {
  const leadDesc = params.description.slice(0, 200);
  const leadText = `${params.title} ${leadDesc}`;
  const titleCountries = identifyEntitiesAndCountries(params.title, params.matchers);
  const leadCountries = identifyEntitiesAndCountries(leadText, params.matchers);
  const allCountries =
    leadCountries.length > 0 ? leadCountries : params.currentCountryIso3s;

  const cleanCurrentLoc = sanitizeLocationName(params.currentLocationName);
  const locParts = cleanCurrentLoc
    ? cleanCurrentLoc.split(",").map((p) => p.trim()).filter(Boolean)
    : [];
  const locCountryText = locParts[locParts.length - 1] ?? cleanCurrentLoc ?? "";
  const currentIso3 =
    matchCountries(locCountryText, params.matchers)[0] ??
    matchCountries(cleanCurrentLoc ?? "", params.matchers)[0] ??
    null;
  const isCountryOnly = params.currentPrecision === "country";

  const titleCity = CITY_GAZETTEER.find((c) => c.pattern.test(params.title));
  const leadCity =
    titleCity ??
    CITY_GAZETTEER.find((c) => c.pattern.test(leadDesc));

  if (leadCity) {
    const { matchedInTitle, matchedStrongInLead } = hasPlaceEvidence(
      leadCity,
      params.title,
      leadDesc
    );
    const sameCountryUpgrade =
      currentIso3 === leadCity.iso3 &&
      ((isCountryOnly && (matchedInTitle || matchedStrongInLead)) ||
        (matchedInTitle &&
          Boolean(cleanCurrentLoc) &&
          !leadCity.pattern.test(cleanCurrentLoc ?? "")));
    const crossCountryUpgrade =
      currentIso3 !== leadCity.iso3 && (matchedInTitle || matchedStrongInLead);

    if (crossCountryUpgrade || sameCountryUpgrade) {
      return {
        lat: leadCity.lat,
        lng: leadCity.lng,
        locationName: `${leadCity.name}, ${leadCity.countryName}`,
        locationPrecision: "city",
        countryIso3s: allCountries.length > 0 ? allCountries : [leadCity.iso3],
        reanchored: true,
      };
    }
  }

  const titleRegion = REGION_GAZETTEER.find((r) => r.pattern.test(params.title));
  const leadRegion =
    titleRegion ??
    REGION_GAZETTEER.find((r) => r.pattern.test(leadDesc));

  if (leadRegion) {
    const { matchedInTitle, matchedStrongInLead } = hasPlaceEvidence(
      leadRegion,
      params.title,
      leadDesc
    );
    const currentRegionHit = REGION_GAZETTEER.find(
      (r) => cleanCurrentLoc && r.pattern.test(cleanCurrentLoc)
    );
    const sameCountryRegionUpgrade =
      currentIso3 === leadRegion.iso3 &&
      ((isCountryOnly && (matchedInTitle || matchedStrongInLead)) ||
        (matchedInTitle &&
          currentRegionHit !== undefined &&
          currentRegionHit.name !== leadRegion.name));
    const crossCountryRegionUpgrade =
      currentIso3 !== leadRegion.iso3 && matchedInTitle;

    if (crossCountryRegionUpgrade || sameCountryRegionUpgrade) {
      return {
        lat: leadRegion.lat,
        lng: leadRegion.lng,
        locationName: `${leadRegion.name}, ${leadRegion.countryName}`,
        locationPrecision: "region",
        countryIso3s: allCountries.length > 0 ? allCountries : [leadRegion.iso3],
        reanchored: true,
      };
    }
  }

  if (
    titleCountries.length > 0 &&
    (!currentIso3 || !titleCountries.includes(currentIso3))
  ) {
    const usaInPrep = /\bin\s+(?:the\s+)?(?:U\.?S\.?(?:A\.?)?|United States)\b/i.test(
      leadText
    );
    const targetIso3 =
      (usaInPrep && titleCountries.includes("USA") ? "USA" : null) ??
      titleCountries.find(
        (iso) =>
          iso !== "USA" &&
          new RegExp(`\\bin\\s+${params.countryLookup.get(iso)?.name ?? iso}\\b`, "i").test(
            leadText
          )
      ) ??
      titleCountries.find((iso) => iso !== "USA") ??
      titleCountries[0];

    const cityForTarget = CITY_GAZETTEER.find(
      (c) => c.iso3 === targetIso3 && c.pattern.test(leadText)
    );
    if (cityForTarget) {
      return {
        lat: cityForTarget.lat,
        lng: cityForTarget.lng,
        locationName: `${cityForTarget.name}, ${cityForTarget.countryName}`,
        locationPrecision: "city",
        countryIso3s: allCountries,
        reanchored: true,
      };
    }

    const regionForTarget = REGION_GAZETTEER.find(
      (r) => r.iso3 === targetIso3 && r.pattern.test(leadText)
    );
    if (regionForTarget) {
      return {
        lat: regionForTarget.lat,
        lng: regionForTarget.lng,
        locationName: `${regionForTarget.name}, ${regionForTarget.countryName}`,
        locationPrecision: "region",
        countryIso3s: allCountries,
        reanchored: true,
      };
    }

    const hub = getNationalCoords(targetIso3, params.countryLookup);
    if (hub) {
      return {
        lat: hub.lat,
        lng: hub.lng,
        locationName: hub.name,
        locationPrecision: "country",
        countryIso3s: allCountries,
        reanchored: true,
      };
    }
  }

  if (isCountryOnly && currentIso3) {
    const hub = getNationalCoords(currentIso3, params.countryLookup);
    if (
      hub &&
      (params.currentLat === null ||
        params.currentLng === null ||
        Math.abs(params.currentLat - hub.lat) > 0.05 ||
        Math.abs(params.currentLng - hub.lng) > 0.05)
    ) {
      return {
        lat: hub.lat,
        lng: hub.lng,
        locationName: hub.name,
        locationPrecision: "country",
        countryIso3s: allCountries,
        reanchored: true,
      };
    }
  }

  return {
    lat: params.currentLat,
    lng: params.currentLng,
    locationName: cleanCurrentLoc,
    locationPrecision: params.currentPrecision,
    countryIso3s: allCountries,
    reanchored: cleanCurrentLoc !== params.currentLocationName,
  };
}

function canonicalizeArticleUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }
  parsed.hash = "";
  parsed.hostname = parsed.hostname.toLowerCase();
  for (const key of Array.from(parsed.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (
      TRACKING_PARAM_PREFIXES.some(
        (prefix) => lower === prefix || lower.startsWith(prefix)
      )
    ) {
      parsed.searchParams.delete(key);
    }
  }
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }
  return parsed.toString();
}

function classifyTitleCategory(title: string): EventCategory {
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(title)) return rule.category;
  }
  return "governance";
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseGdeltDateAdded(raw: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const [, y, mo, d, hh, mm, ss] = m;
  const dt = new Date(`${y}-${mo}-${d}T${hh}:${mm}:${ss}Z`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatActorName(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return "";
  return cleaned.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function unzipSingleCsvBuffer(zipBuffer: Buffer): string {
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const eocdOffset = zipBuffer.lastIndexOf(eocdSig);
  if (eocdOffset === -1) {
    throw new Error("Invalid ZIP archive: EOCD not found");
  }
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const compressionMethod = zipBuffer.readUInt16LE(cdOffset + 10);
  const compressedSize = zipBuffer.readUInt32LE(cdOffset + 20);
  const localHeaderOffset = zipBuffer.readUInt32LE(cdOffset + 42);
  const fileNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
  const extraFieldLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + fileNameLen + extraFieldLen;
  const compressedSlice = zipBuffer.subarray(
    dataStart,
    dataStart + compressedSize
  );

  if (compressionMethod === 8) {
    return inflateRawSync(compressedSlice).toString("utf8");
  }
  if (compressionMethod === 0) {
    return compressedSlice.toString("utf8");
  }
  throw new Error(`Unsupported ZIP compression method: ${compressionMethod}`);
}

function decodeBasicHtml(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10))
    )
    .replace(/&nbsp;/gi, " ")
    .replace(/&hellip;/gi, "...")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function deriveHeadlineFromUrl(rawUrl: string): string | null {
  try {
    const pathname = new URL(rawUrl).pathname;
    const segments = pathname
      .split("/")
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length > 0 &&
          !/^\d+$/.test(s) &&
          !/^article_[0-9a-f-]+(?:\.html?)?$/i.test(s)
      );
    const slug = segments[segments.length - 1];
    if (!slug) return null;
    const cleaned = slug
      .replace(/\.(html?|php|aspx?)$/i, "")
      .replace(/[-_]\d{6,}(?:_\d+)?$/i, "")
      .replace(/-[a-z0-9]{4,10}$/i, (m) => (/\d/.test(m) ? "" : m))
      .replace(/[-_]+/g, " ")
      .trim();
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length < 4) return null;
    const sentence = words.join(" ");
    return sentence.charAt(0).toUpperCase() + sentence.slice(1);
  } catch {
    return null;
  }
}

function cleanPublisherSuffix(title: string): string {
  return title.replace(/\s+[|\-–—]\s+[^|\-–—]{2,40}$/, "").trim();
}

const KOSMOS_BOT_USER_AGENT =
  "KOSMOS-Metadata-Bot/1.0 (+https://kosmosgeo.vercel.app/methodology)";
const NOSNIPPET_PATTERN = /\b(nosnippet|max-snippet:\s*0)\b/i;

function isAllowedByRobotsTxt(rawText: string, pathWithQuery: string): boolean {
  const groups: Array<{
    agents: string[];
    rules: Array<{ allow: boolean; pattern: string }>;
  }> = [];
  let currentAgents: string[] = [];
  let currentRules: Array<{ allow: boolean; pattern: string }> = [];
  let seenRule = false;

  const flush = () => {
    if (currentAgents.length > 0) {
      groups.push({ agents: currentAgents, rules: currentRules });
    }
    currentAgents = [];
    currentRules = [];
    seenRule = false;
  };

  for (const rawLine of rawText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (seenRule) flush();
      if (val) currentAgents.push(val.toLowerCase());
    } else if (field === "disallow" && currentAgents.length > 0) {
      seenRule = true;
      if (val) currentRules.push({ allow: false, pattern: val });
    } else if (field === "allow" && currentAgents.length > 0) {
      seenRule = true;
      if (val) currentRules.push({ allow: true, pattern: val });
    }
  }
  flush();

  const botGroups = groups.filter((g) =>
    g.agents.some((a) => a === "kosmos-metadata-bot" || a === "kosmos")
  );
  const targets =
    botGroups.length > 0
      ? botGroups
      : groups.filter((g) => g.agents.includes("*"));
  if (targets.length === 0) return true;

  let bestLen = -1;
  let bestAllow = true;
  for (const group of targets) {
    for (const rule of group.rules) {
      const anchored = rule.pattern.endsWith("$");
      const core = anchored ? rule.pattern.slice(0, -1) : rule.pattern;
      const escaped = core
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*");
      if (new RegExp(`^${escaped}${anchored ? "$" : ""}`).test(pathWithQuery)) {
        const len = rule.pattern.length;
        if (len > bestLen || (len === bestLen && rule.allow)) {
          bestLen = len;
          bestAllow = rule.allow;
        }
      }
    }
  }
  return bestAllow;
}

function createRobotsChecker() {
  const cache = new Map<string, Promise<string | null | "blocked">>();
  const load = (origin: string) => {
    const existing = cache.get(origin);
    if (existing) return existing;
    const req = (async (): Promise<string | null | "blocked"> => {
      try {
        const res = await fetch(`${origin}/robots.txt`, {
          headers: { Accept: "text/plain", "User-Agent": KOSMOS_BOT_USER_AGENT },
          signal: AbortSignal.timeout(3500),
        });
        if (res.status === 404 || res.status === 410) return null;
        if (!res.ok) return "blocked";
        return (await res.text()).slice(0, 200_000);
      } catch {
        return "blocked";
      }
    })();
    cache.set(origin, req);
    return req;
  };
  return async (rawUrl: string): Promise<boolean> => {
    try {
      const parsed = new URL(rawUrl);
      const txt = await load(parsed.origin);
      if (txt === "blocked") return false;
      if (txt === null) return true;
      return isAllowedByRobotsTxt(txt, `${parsed.pathname}${parsed.search}`);
    } catch {
      return false;
    }
  };
}

function isNoisyMetaDescription(desc: string, title: string | null): boolean {
  if (desc.length < 48) return true;
  if (/\b(enable javascript|cookies|subscribe to read|cloudflare)\b/i.test(desc)) {
    return true;
  }
  if ((desc.match(/\|/g) ?? []).length >= 2) return true;
  if (/\b(news columns|interviews\s*&\s*more|all latest news)\b/i.test(desc)) {
    return true;
  }
  if (title) {
    const cleanD = desc.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const cleanT = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (cleanD === cleanT || (cleanD.startsWith(cleanT) && cleanD.length - cleanT.length < 35)) {
      return true;
    }
  }
  return false;
}

function extractHeadMeta(htmlChunk: string): {
  title: string | null;
  description: string | null;
} {
  const htmlHead = htmlChunk.split(/<\/head>/i)[0] ?? htmlChunk;

  const robotsMeta =
    /<meta[^>]+name=["'](?:robots|googlebot)["'][^>]+content=["']([^"']{1,160})["']/i.exec(
      htmlHead
    )?.[1] ??
    /<meta[^>]+content=["']([^"']{1,160})["'][^>]+name=["'](?:robots|googlebot)["']/i.exec(
      htmlHead
    )?.[1];
  if (robotsMeta && NOSNIPPET_PATTERN.test(robotsMeta)) {
    return { title: null, description: null };
  }

  const ogTitle =
    /<meta[^>]+(?:property|name)=["'](?:og:title|twitter:title)["'][^>]+content=["']([\s\S]{8,300}?)["']/i.exec(
      htmlHead
    )?.[1] ??
    /<meta[^>]+content=["']([\s\S]{8,300}?)["'][^>]+(?:property|name)=["'](?:og:title|twitter:title)["']/i.exec(
      htmlHead
    )?.[1];
  const rawTitleTag = /<title[^>]*>([\s\S]{8,300}?)<\/title>/i.exec(
    htmlHead
  )?.[1];

  let title = ogTitle
    ? decodeBasicHtml(ogTitle)
    : rawTitleTag
      ? cleanPublisherSuffix(decodeBasicHtml(rawTitleTag))
      : null;
  if (
    title &&
    /\b(just a moment|access denied|attention required|cloudflare|403 forbidden|404 not found)\b/i.test(
      title
    )
  ) {
    title = null;
  }

  const descMatch =
    /<meta[^>]+(?:name|property)=["'](?:description|og:description|twitter:description)["'][^>]+content=["']([\s\S]{20,600}?)["']/i.exec(
      htmlHead
    )?.[1] ??
    /<meta[^>]+content=["']([\s\S]{20,600}?)["'][^>]+(?:name|property)=["'](?:description|og:description|twitter:description)["']/i.exec(
      htmlHead
    )?.[1];
  let description = descMatch ? decodeBasicHtml(descMatch) : null;
  if (description && isNoisyMetaDescription(description, title)) {
    description = null;
  }

  return { title, description };
}

async function fetchArticleHeadMeta(
  url: string,
  isRobotsAllowed: (target: string) => Promise<boolean>
): Promise<{
  title: string | null;
  description: string | null;
}> {
  try {
    if (!(await isRobotsAllowed(url))) {
      return { title: null, description: null };
    }
    const res = await fetch(url, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": KOSMOS_BOT_USER_AGENT,
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return { title: null, description: null };
    const xRobotsTag = res.headers.get("x-robots-tag");
    if (xRobotsTag && NOSNIPPET_PATTERN.test(xRobotsTag)) {
      return { title: null, description: null };
    }
    const reader = res.body?.getReader();
    if (!reader) return { title: null, description: null };
    let htmlChunk = "";
    const decoder = new TextDecoder();
    while (htmlChunk.length < 64000) {
      const { done, value } = await reader.read();
      if (done) break;
      htmlChunk += decoder.decode(value, { stream: true });
      if (htmlChunk.includes("</head>")) {
        break;
      }
    }
    await reader.cancel().catch(() => {});
    return extractHeadMeta(htmlChunk);
  } catch {
    return { title: null, description: null };
  }
}

async function enrichItemsHeadMeta(
  items: NormalizedFeedItem[],
  countryLookup: Map<string, { name: string; centroidLat: number; centroidLng: number }>,
  matchers: Array<{ iso3: string; patterns: RegExp[] }>,
  isRobotsAllowed: (target: string) => Promise<boolean>
): Promise<NormalizedFeedItem[]> {
  const verified: NormalizedFeedItem[] = [];
  await Promise.allSettled(
    items.map(async (item) => {
      const { title, description } = await fetchArticleHeadMeta(
        item.originalUrl,
        isRobotsAllowed
      );
      if (!description) return;
      if (title) item.title = title.slice(0, 500);
      if (NON_GEOPOLITICAL_TITLE_PATTERN.test(item.title)) return;
      item.summary = truncateAtBoundary(description, 280);

      const titleCat = classifyTitleCategory(`${item.title} ${description.slice(0, 140)}`);
      if (titleCat !== "governance") item.category = titleCat;

      const resolved = resolveHeadlineGeography({
        title: item.title,
        description: item.summary,
        currentLat: item.lat,
        currentLng: item.lng,
        currentLocationName: item.locationName,
        currentPrecision: item.locationPrecision,
        currentCountryIso3s: item.countryIso3s,
        countryLookup,
        matchers,
      });
      item.lat = resolved.lat;
      item.lng = resolved.lng;
      item.locationName = resolved.locationName;
      item.locationPrecision = resolved.locationPrecision;
      item.countryIso3s = resolved.countryIso3s;

      verified.push(item);
    })
  );
  return verified;
}

async function fetchGdeltV2Items(
  validIso3Set: Set<string>,
  countryLookup: Map<string, { name: string; centroidLat: number; centroidLng: number }>,
  matchers: Array<{ iso3: string; patterns: RegExp[] }>,
  isRobotsAllowed: (target: string) => Promise<boolean>,
  maxRecords = 25
): Promise<NormalizedFeedItem[]> {
  const lastRes = await fetch(GDELT_LAST_UPDATE_URL, {
    signal: AbortSignal.timeout(15000),
  });
  if (!lastRes.ok) {
    throw new Error(`GDELT lastupdate.txt HTTP ${lastRes.status}`);
  }
  const manifest = await lastRes.text();
  const exportLine = manifest
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/)[2])
    .find((url) => Boolean(url && url.endsWith(".export.CSV.zip")));

  if (!exportLine) {
    throw new Error("No .export.CSV.zip URL in GDELT manifest");
  }

  const secureExportUrl = exportLine.replace(/^http:\/\//i, "https://");
  const zipRes = await fetch(secureExportUrl, {
    signal: AbortSignal.timeout(20000),
  });
  if (!zipRes.ok) {
    throw new Error(`GDELT CSV ZIP HTTP ${zipRes.status}`);
  }

  const csvText = unzipSingleCsvBuffer(
    Buffer.from(await zipRes.arrayBuffer())
  );
  const retrievedAt = new Date();
  const results: NormalizedFeedItem[] = [];
  const seenUrls = new Set<string>();

  for (const line of csvText.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (results.length >= maxRecords) break;

    const cols = line.split("\t");
    if (cols.length < 61) continue;

    const rootCode = (cols[28] ?? "").trim();
    const cameoInfo = CAMEO_ROOT_MAP[rootCode];
    if (!cameoInfo) continue;

    const actor1Iso = (cols[7] ?? "").trim().toUpperCase();
    const actor2Iso = (cols[17] ?? "").trim().toUpperCase();
    const linkedIso3s = Array.from(
      new Set(
        [actor1Iso, actor2Iso].filter(
          (code) => code.length === 3 && validIso3Set.has(code)
        )
      )
    );
    if (linkedIso3s.length === 0) continue;

    const locationName = (cols[52] ?? "").trim();
    const lat = Number.parseFloat((cols[56] ?? "").trim());
    const lng = Number.parseFloat((cols[57] ?? "").trim());
    if (
      !locationName ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      continue;
    }

    const rawUrl = (cols[60] ?? "").trim();
    if (!rawUrl || NON_GEOPOLITICAL_URL_PATTERN.test(rawUrl)) continue;

    const isBilateral = linkedIso3s.length >= 2;
    if (!isBilateral && !GEOPOLITICAL_URL_HINT_PATTERN.test(rawUrl)) {
      continue;
    }

    let canonicalUrl: string;
    let domain: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(rawUrl);
      domain = new URL(canonicalUrl).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }

    if (seenUrls.has(canonicalUrl)) continue;
    seenUrls.add(canonicalUrl);

    const publishedAt = parseGdeltDateAdded(cols[59] ?? "");
    if (!publishedAt) continue;

    const actor1Name = formatActorName(cols[6] ?? "");
    const actor2Name = formatActorName(cols[16] ?? "");
    if (!isBilateral && /^police|sheriff$/i.test(actor1Name)) continue;

    const actorsLabel = [actor1Name, actor2Name].filter(Boolean).join(" & ");
    const slugHeadline = deriveHeadlineFromUrl(canonicalUrl);

    const title =
      slugHeadline ??
      (actorsLabel
        ? `${actorsLabel}: ${cameoInfo.label} (${locationName})`
        : `${cameoInfo.label} in ${locationName}`);

    const urlHash = createHash("sha256").update(canonicalUrl).digest("hex");
    const externalKey = `gdelt-v2:${urlHash.slice(0, 32)}`;
    const contextSummary = actorsLabel
      ? `${cameoInfo.label} involving ${actorsLabel} near ${locationName}, reported by ${domain}.`
      : `${cameoInfo.label} near ${locationName}, reported by ${domain}.`;

    const geoType = (cols[51] ?? "").trim();
    const precision: "city" | "region" | "country" =
      geoType === "2" || geoType === "5"
        ? "region"
        : geoType === "3" || geoType === "4" || locationName.includes(",")
          ? "city"
          : "country";

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary: contextSummary,
      originalUrl: canonicalUrl,
      publisherDomain: domain,
      language: null,
      occurredAt: publishedAt,
      publishedAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName,
      locationPrecision: precision,
      category: cameoInfo.category,
      epistemicStatus: "unverified_report",
      countryIso3s: linkedIso3s,
    });
  }

  return await enrichItemsHeadMeta(results, countryLookup, matchers, isRobotsAllowed);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&nbsp;/g, " ");
}

function extractXmlTag(block: string, tag: string): string | null {
  const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(
    block
  );
  if (!match) return null;
  const cleaned = decodeXmlEntities(match[1])
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

async function fetchUnNewsItems(
  matchers: Array<{ iso3: string; patterns: RegExp[] }>,
  maxRecords = 15
): Promise<NormalizedFeedItem[]> {
  const res = await fetch(UN_NEWS_RSS_URL, {
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml",
      "User-Agent": "KOSMOS-Intelligence-Ingestor/0.1",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`UN News RSS HTTP ${res.status}`);
  }
  const xml = await res.text();
  const retrievedAt = new Date();
  const results: NormalizedFeedItem[] = [];

  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    if (results.length >= maxRecords) break;
    const block = match[1];
    const title = extractXmlTag(block, "title");
    const rawLink = extractXmlTag(block, "link");
    const rawPubDate = extractXmlTag(block, "pubDate");
    const description = extractXmlTag(block, "description");
    if (!title || !rawLink || !rawPubDate) continue;

    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(rawLink);
    } catch {
      continue;
    }
    const publishedAt = new Date(rawPubDate);
    if (Number.isNaN(publishedAt.getTime())) continue;

    const urlHash = createHash("sha256").update(canonicalUrl).digest("hex");
    const externalKey = `un-news:${urlHash.slice(0, 32)}`;
    const matchedCountries = new Set<string>();
    for (const entry of matchers) {
      if (entry.patterns.some((p) => p.test(title))) {
        matchedCountries.add(entry.iso3);
      }
    }

    const summary = description
      ? `${description.slice(0, 280)}${description.length > 280 ? "..." : ""}`
      : `Official United Nations News dispatch published ${publishedAt.toISOString()}.`;

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary,
      originalUrl: canonicalUrl,
      publisherDomain: "news.un.org",
      language: "English",
      occurredAt: publishedAt,
      publishedAt,
      fetchedAt: retrievedAt,
      lat: null,
      lng: null,
      locationName: null,
      locationPrecision: null,
      category: classifyTitleCategory(`${title} ${description ?? ""}`),
      epistemicStatus: "corroborated_report",
      countryIso3s: Array.from(matchedCountries),
    });
  }

  return results;
}

function matchCountries(
  text: string,
  matchers: Array<{ iso3: string; patterns: RegExp[] }>
): string[] {
  const matched = new Set<string>();
  for (const entry of matchers) {
    if (entry.patterns.some((p) => p.test(text))) {
      matched.add(entry.iso3);
    }
  }
  return Array.from(matched);
}

async function fetchUsgsItems(
  matchers: Array<{ iso3: string; patterns: RegExp[] }>,
  maxRecords = 40
): Promise<NormalizedFeedItem[]> {
  const res = await fetch(
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson",
    {
      headers: { Accept: "application/json", "User-Agent": "KOSMOS-Geopolitics/1.0" },
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
  const payload = (await res.json()) as {
    features?: Array<{
      id?: string;
      properties?: Record<string, unknown>;
      geometry?: { coordinates?: unknown[] };
    }>;
  };
  const retrievedAt = new Date();
  const results: NormalizedFeedItem[] = [];

  for (const raw of payload.features ?? []) {
    if (results.length >= maxRecords) break;
    const props = raw.properties;
    const coords = raw.geometry?.coordinates;
    if (!props || !Array.isArray(coords) || coords.length < 2) continue;

    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    const depthKm = coords.length >= 3 ? Number(coords[2]) : null;
    const mag = Number(props.mag);
    const timeMs = Number(props.time);
    if (
      !Number.isFinite(lng) ||
      !Number.isFinite(lat) ||
      !Number.isFinite(mag) ||
      !Number.isFinite(timeMs)
    ) {
      continue;
    }

    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(String(props.url ?? ""));
    } catch {
      continue;
    }

    const occurredAt = new Date(timeMs);
    if (Number.isNaN(occurredAt.getTime())) continue;
    const place =
      typeof props.place === "string" && props.place.trim()
        ? props.place.trim()
        : "Global seismic zone";
    const title =
      typeof props.title === "string" && props.title.trim()
        ? props.title.trim()
        : `M ${mag.toFixed(1)} Earthquake — ${place}`;
    const externalKey = `usgs-eq:${String(raw.id ?? createHash("sha256").update(canonicalUrl).digest("hex").slice(0, 16))}`;
    const depthText =
      depthKm !== null && Number.isFinite(depthKm)
        ? ` at ${depthKm.toFixed(1)} km depth`
        : "";
    const sig = Number.isFinite(Number(props.sig)) ? Number(props.sig) : null;
    const status = typeof props.status === "string" ? props.status : "reviewed";
    const tsunamiNote =
      Number(props.tsunami) === 1 ? " Tsunami alert issued." : "";

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary: `Magnitude ${mag.toFixed(1)} earthquake recorded${depthText} near ${place}. USGS telemetry status: ${status}${sig !== null ? ` (significance ${sig})` : ""}.${tsunamiNote}`.slice(0, 320),
      originalUrl: canonicalUrl,
      publisherDomain: "earthquake.usgs.gov",
      language: "English",
      occurredAt,
      publishedAt: occurredAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName: place.slice(0, 200),
      locationPrecision: "exact",
      category: "disaster",
      epistemicStatus: "verified_fact",
      countryIso3s: matchCountries(place, matchers),
    });
  }

  return results;
}

async function fetchNasaEonetItems(
  matchers: Array<{ iso3: string; patterns: RegExp[] }>,
  maxRecords = 20
): Promise<NormalizedFeedItem[]> {
  const res = await fetch(
    "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=40",
    {
      headers: { Accept: "application/json", "User-Agent": "KOSMOS-Geopolitics/1.0" },
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!res.ok) throw new Error(`NASA EONET HTTP ${res.status}`);
  const payload = (await res.json()) as {
    events?: Array<{
      id?: string;
      title?: string;
      description?: string | null;
      link?: string;
      categories?: Array<{ title?: string }>;
      sources?: Array<{ url?: string }>;
      geometry?: Array<{
        date?: string;
        type?: string;
        coordinates?: unknown[];
        magnitudeValue?: number;
        magnitudeUnit?: string;
      }>;
    }>;
  };
  const retrievedAt = new Date();
  const results: NormalizedFeedItem[] = [];

  for (const evt of payload.events ?? []) {
    if (results.length >= maxRecords) break;
    const title = String(evt.title ?? "").trim();
    const id = String(evt.id ?? "").trim();
    if (!title || !id || /prescribed\s+fire|\brx\b/i.test(title)) continue;

    const latestGeom = [...(evt.geometry ?? [])]
      .reverse()
      .find(
        (g) =>
          g.type === "Point" &&
          Array.isArray(g.coordinates) &&
          g.coordinates.length >= 2
      );
    if (!latestGeom || !Array.isArray(latestGeom.coordinates)) continue;

    const lng = Number(latestGeom.coordinates[0]);
    const lat = Number(latestGeom.coordinates[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

    const occurredAt = latestGeom.date ? new Date(latestGeom.date) : retrievedAt;
    if (Number.isNaN(occurredAt.getTime())) continue;

    const urlCandidate = evt.sources?.[0]?.url ?? evt.link ?? "";
    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(urlCandidate);
    } catch {
      continue;
    }

    const catTitle = evt.categories?.[0]?.title?.trim() ?? "Natural Hazard";
    const magText =
      Number.isFinite(Number(latestGeom.magnitudeValue)) &&
      latestGeom.magnitudeUnit
        ? ` Latest observed intensity: ${latestGeom.magnitudeValue} ${latestGeom.magnitudeUnit}.`
        : "";
    const desc =
      evt.description?.trim() ||
      `Active ${catTitle.toLowerCase()} tracked by NASA Earth Observatory Natural Event Tracker near ${lat.toFixed(1)}°, ${lng.toFixed(1)}°.`;

    results.push({
      externalId: `nasa-eonet:${id}`,
      externalItemId: `nasa-eonet:${id}`,
      title: title.slice(0, 500),
      summary: `${desc}${magText}`.trim().slice(0, 320),
      originalUrl: canonicalUrl,
      publisherDomain: new URL(canonicalUrl).hostname.replace(/^www\./i, ""),
      language: "English",
      occurredAt,
      publishedAt: occurredAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName: title.slice(0, 180),
      locationPrecision: "exact",
      category: "disaster",
      epistemicStatus: "verified_fact",
      countryIso3s: matchCountries(title, matchers),
    });
  }

  return results;
}

async function fetchGdacsItems(
  matchers: Array<{ iso3: string; patterns: RegExp[] }>,
  maxRecords = 35
): Promise<NormalizedFeedItem[]> {
  const res = await fetch("https://www.gdacs.org/xml/rss.xml", {
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml",
      "User-Agent": "KOSMOS-Geopolitics/1.0",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`GDACS RSS HTTP ${res.status}`);
  const xml = await res.text();
  const retrievedAt = new Date();
  const results: NormalizedFeedItem[] = [];

  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    if (results.length >= maxRecords) break;
    const block = match[1];
    const title = extractXmlTag(block, "title");
    const rawLink = extractXmlTag(block, "link");
    const rawPubDate =
      extractXmlTag(block, "gdacs:fromdate") ?? extractXmlTag(block, "pubDate");
    const description = extractXmlTag(block, "description");
    const countryName = extractXmlTag(block, "gdacs:country");
    const alertLevel = extractXmlTag(block, "gdacs:alertlevel") ?? "";
    const eventType = extractXmlTag(block, "gdacs:eventtype") ?? "";
    const eventIdTag = extractXmlTag(block, "gdacs:eventid");

    let lat: number | null = extractXmlTag(block, "geo:lat")
      ? Number(extractXmlTag(block, "geo:lat"))
      : null;
    let lng: number | null = extractXmlTag(block, "geo:long")
      ? Number(extractXmlTag(block, "geo:long"))
      : null;
    const georssPoint = extractXmlTag(block, "georss:point");
    if ((lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) && georssPoint) {
      const parts = georssPoint.trim().split(/\s+/);
      if (parts.length >= 2) {
        lat = Number(parts[0]);
        lng = Number(parts[1]);
      }
    }
    if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      lat = null;
      lng = null;
    }

    if (!title || !rawLink || !rawPubDate) continue;
    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(rawLink);
    } catch {
      continue;
    }
    const occurredAt = new Date(rawPubDate);
    if (Number.isNaN(occurredAt.getTime())) continue;

    const hash = createHash("sha256").update(canonicalUrl).digest("hex");
    const externalKey =
      eventType && eventIdTag
        ? `gdacs:${eventType.toLowerCase()}-${eventIdTag}`
        : `gdacs:${hash.slice(0, 28)}`;
    const isHumanitarian =
      /red|orange/i.test(alertLevel) ||
      /^(FL|TC|DR)$/i.test(eventType) ||
      /\b(affected|million|displaced|humanitarian|casualt)\b/i.test(
        `${title} ${description ?? ""}`
      );

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary: description
        ? `${description.slice(0, 280)}${description.length > 280 ? "..." : ""}`
        : `${title}. UN & European Commission GDACS alert.`,
      originalUrl: canonicalUrl,
      publisherDomain: "gdacs.org",
      language: "English",
      occurredAt,
      publishedAt: occurredAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName: countryName ?? null,
      locationPrecision: lat !== null && lng !== null ? "exact" : "country",
      category: isHumanitarian ? "humanitarian" : "disaster",
      epistemicStatus: "corroborated_report",
      countryIso3s: matchCountries(
        [countryName, title].filter(Boolean).join(" "),
        matchers
      ),
    });
  }

  return results;
}

async function verifyCronToken(presented: string | null): Promise<boolean> {
  if (!presented) return false;
  const dbUrl = Deno.env.get("SUPABASE_DB_URL");
  if (!dbUrl) return false;

  const sql = postgres(dbUrl, { max: 1, prepare: false });
  try {
    const rows = await sql<{ decrypted_secret: string }[]>`
      SELECT decrypted_secret
      FROM vault.decrypted_secrets
      WHERE name = 'kosmos_cron_token'
      LIMIT 1
    `;
    const expected = rows[0]?.decrypted_secret;
    if (!expected) return false;

    const a = new TextEncoder().encode(presented);
    const b = new TextEncoder().encode(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } finally {
    await sql.end({ timeout: 2 });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const presentedToken = req.headers.get("x-kosmos-cron-token");
  if (!presentedToken) {
    return new Response(JSON.stringify({ error: "Missing cron token" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const authorized = await verifyCronToken(presentedToken);
  if (!authorized) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return new Response(
      JSON.stringify({ error: "Supabase service credentials unavailable" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Load country reference directly from Supabase
  const { data: countryRows, error: countryErr } = await supabase
    .from("countries")
    .select("iso3, name, official_name, centroid_lat, centroid_lng");
  if (countryErr) {
    return new Response(
      JSON.stringify({ error: `Failed to load countries: ${countryErr.message}` }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  const validIso3Set = new Set<string>();
  const countryLookup = new Map<
    string,
    { name: string; centroidLat: number; centroidLng: number }
  >();
  const matchers: Array<{ iso3: string; patterns: RegExp[] }> = [];
  for (const row of countryRows ?? []) {
    const iso3 = String(row.iso3 ?? "").toUpperCase();
    if (iso3.length !== 3) continue;
    validIso3Set.add(iso3);
    countryLookup.set(iso3, {
      name: String(row.name ?? iso3),
      centroidLat: Number(row.centroid_lat ?? 0),
      centroidLng: Number(row.centroid_lng ?? 0),
    });

    const terms = new Set<string>();
    const hasCustomAliases = Boolean(CURATED_COUNTRY_ALIASES[iso3]);
    if (typeof row.name === "string" && row.name.length >= 4 && (!hasCustomAliases || iso3 !== "COG")) {
      terms.add(row.name);
    }
    if (typeof row.official_name === "string" && row.official_name.length >= 4) {
      terms.add(row.official_name);
    }
    for (const alias of CURATED_COUNTRY_ALIASES[iso3] ?? []) {
      terms.add(alias);
    }
    const patterns = Array.from(terms).map((term) => {
      const escaped = escapeRegex(term);
      const endsWithWordChar = /\w$/.test(term);
      return new RegExp(
        endsWithWordChar ? `\\b${escaped}\\b` : `\\b${escaped}(?!\\w)`,
        "i"
      );
    });
    if (patterns.length > 0) matchers.push({ iso3, patterns });
  }

  const persistBatch = async (
    sourceRecord: SourceSeedRecord,
    items: NormalizedFeedItem[]
  ) => {
    const { data: sourceRow, error: sourceErr } = await supabase
      .from("sources")
      .upsert(sourceRecord, { onConflict: "name" })
      .select("id")
      .single();

    if (sourceErr || !sourceRow?.id) {
      throw new Error(
        `Failed to register source ${sourceRecord.name}: ${sourceErr?.message ?? "no ID"}`
      );
    }

    const sourceId = sourceRow.id as string;
    let inserted = 0;
    let duplicates = 0;
    let failed = 0;

    for (const item of items) {
      try {
        const { data: existing, error: lookupErr } = await supabase
          .from("event_sources")
          .select("id")
          .eq("source_id", sourceId)
          .eq("external_item_id", item.externalItemId)
          .maybeSingle();

        if (lookupErr) throw new Error(lookupErr.message);

        if (existing) {
          await supabase
            .from("event_sources")
            .update({ fetched_at: item.fetchedAt.toISOString() })
            .eq("id", existing.id);
          duplicates++;
          continue;
        }

        const severityLevel = computeImportanceScore({
          category: item.category,
          epistemicStatus: item.epistemicStatus,
          title: item.title,
          summary: item.summary,
          countryCount: item.countryIso3s.length,
          locationPrecision: item.locationPrecision,
        });

        const { data: evtRow, error: evtErr } = await supabase
          .from("events")
          .insert({
            title: item.title,
            summary: item.summary,
            category: item.category,
            severity_level: severityLevel,
            occurred_at: item.occurredAt.toISOString(),
            published_at: item.publishedAt.toISOString(),
            lat: item.lat,
            lng: item.lng,
            location_name: item.locationName,
            location_precision: item.locationPrecision,
            epistemic_status: item.epistemicStatus,
            is_simulated: false,
            external_id: item.externalId,
          })
          .select("id")
          .single();

        if (evtErr) {
          if (evtErr.code === "23505") {
            duplicates++;
            continue;
          }
          throw new Error(evtErr.message);
        }

        const eventId = evtRow.id as string;
        const { error: srcErr } = await supabase.from("event_sources").insert({
          event_id: eventId,
          source_id: sourceId,
          original_url: item.originalUrl,
          original_title: item.title,
          publisher_domain: item.publisherDomain,
          language: item.language,
          external_item_id: item.externalItemId,
          metadata: null,
          source_published_at: item.publishedAt.toISOString(),
          fetched_at: item.fetchedAt.toISOString(),
        });

        if (srcErr) {
          await supabase.from("events").delete().eq("id", eventId);
          if (srcErr.code === "23505") {
            duplicates++;
            continue;
          }
          throw new Error(srcErr.message);
        }

        if (item.countryIso3s.length > 0) {
          await supabase.from("event_countries").upsert(
            item.countryIso3s.map((iso3) => ({
              event_id: eventId,
              country_iso3: iso3,
              role: "actor",
            })),
            {
              onConflict: "event_id,country_iso3,role",
              ignoreDuplicates: true,
            }
          );
        }

        inserted++;
      } catch (err) {
        failed++;
        console.error("[sync-live-feeds] item error:", err);
      }
    }

    return {
      sourceName: sourceRecord.name,
      fetched: items.length,
      inserted,
      duplicates,
      failed,
    };
  };

  const feeds: Array<{
    sourceName: string;
    fetched: number;
    inserted: number;
    duplicates: number;
    failed: number;
  }> = [];
  const errors: string[] = [];
  const isRobotsAllowed = createRobotsChecker();

  const feedRuns: Array<{
    label: string;
    source: SourceSeedRecord;
    promise: Promise<NormalizedFeedItem[]>;
  }> = [
    {
      label: "GDELT v2",
      source: GDELT_V2_SOURCE,
      promise: fetchGdeltV2Items(
        validIso3Set,
        countryLookup,
        matchers,
        isRobotsAllowed,
        45
      ),
    },
    {
      label: "UN News",
      source: UN_NEWS_SOURCE,
      promise: fetchUnNewsItems(matchers, 25),
    },
    {
      label: "USGS Earthquakes",
      source: USGS_SOURCE,
      promise: fetchUsgsItems(matchers, 40),
    },
    {
      label: "NASA EONET",
      source: NASA_EONET_SOURCE,
      promise: fetchNasaEonetItems(matchers, 20),
    },
    {
      label: "GDACS Alerts",
      source: GDACS_SOURCE,
      promise: fetchGdacsItems(matchers, 35),
    },
  ];

  const settled = await Promise.allSettled(feedRuns.map((r) => r.promise));
  for (let i = 0; i < settled.length; i++) {
    const run = feedRuns[i];
    const outcome = settled[i];
    if (outcome.status === "fulfilled") {
      try {
        feeds.push(await persistBatch(run.source, outcome.value));
      } catch (err) {
        errors.push(
          `${run.label} persist: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    } else {
      errors.push(
        `${run.label}: ${outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason)}`
      );
    }
  }

  // Enrich any legacy GDELT v2 rows that still carry boilerplate CAMEO summaries
  // Cleanup messy summaries/HTML entities, filter non-geopolitical fluff,
  // reclassify obvious categories, and re-anchor mismatched GDELT coordinates.
  let legacyUpdated = 0;
  let legacyRemoved = 0;
  const { data: auditRows } = await supabase
    .from("events")
    .select(
      "id, title, summary, category, severity_level, epistemic_status, lat, lng, location_name, location_precision, external_id, event_sources ( id, original_url, publisher_domain ), event_countries ( country_iso3 )"
    )
    .order("occurred_at", { ascending: false })
    .limit(900);

  if (auditRows && auditRows.length > 0) {
    const needsWebFetch = (row: (typeof auditRows)[number]) => {
      const s = String(row.summary ?? "");
      const t = String(row.title ?? "");
      return (
        /^Geopolitical report/i.test(s) ||
        /reported by [a-z0-9.-]+\.$/i.test(s) ||
        /^Automated GDELT v2/i.test(s) ||
        /^Article\s/i.test(t) ||
        /&#/.test(t) ||
        (s.match(/\|/g) ?? []).length >= 2 ||
        s.length < 48
      );
    };

    const chunkSize = 30;
    for (let i = 0; i < auditRows.length; i += chunkSize) {
      const batch = auditRows.slice(i, i + chunkSize);
      await Promise.allSettled(
        batch.map(async (row) => {
          const extId = String(row.external_id ?? "");
          if (extId.startsWith("usgs-eq:") || extId.startsWith("nasa-eonet:")) {
            return;
          }

          const srcList = Array.isArray(row.event_sources) ? row.event_sources : [];
          const src = srcList[0] as { id?: string; original_url?: string } | undefined;
          const url = src?.original_url;
          const countryLinks = Array.isArray(row.event_countries)
            ? row.event_countries.map((c: { country_iso3: string }) => c.country_iso3)
            : [];

          if (
            (url && NON_GEOPOLITICAL_URL_PATTERN.test(url)) ||
            /^Police\s+—/i.test(String(row.title ?? "")) ||
            NON_GEOPOLITICAL_TITLE_PATTERN.test(String(row.title ?? ""))
          ) {
            await supabase.from("events").delete().eq("id", row.id);
            legacyRemoved++;
            return;
          }

          let nextTitle = cleanPublisherSuffix(decodeBasicHtml(String(row.title ?? "")));
          let nextSummary = decodeBasicHtml(String(row.summary ?? ""));

          if (row.location_name) {
            const rawLoc = String(row.location_name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            nextSummary = nextSummary.replace(new RegExp(`\\s*\\(${rawLoc}\\)\\s*$`), "").trim();
          }
          nextSummary = nextSummary.replace(/\s*\([A-Z][^()]{2,55}(?:,[^()]+)+\)\s*$/, "").trim();

          if (needsWebFetch(row) && url) {
            const headMeta = await fetchArticleHeadMeta(url, isRobotsAllowed);
            if (headMeta.title) nextTitle = headMeta.title.slice(0, 500);
            if (headMeta.description) {
              nextSummary = headMeta.description;
            }
          }

          const stillBad =
            /^Geopolitical report/i.test(nextSummary) ||
            /reported by [a-z0-9.-]+\.$/i.test(nextSummary) ||
            nextSummary.length < 48 ||
            (nextSummary.match(/\|/g) ?? []).length >= 2 ||
            NON_GEOPOLITICAL_TITLE_PATTERN.test(nextTitle);

          if (stillBad) {
            await supabase.from("events").delete().eq("id", row.id);
            legacyRemoved++;
            return;
          }

          nextSummary = truncateAtBoundary(nextSummary, 280);
          const titleCat = classifyTitleCategory(`${nextTitle} ${nextSummary.slice(0, 140)}`);
          const nextCategory =
            titleCat !== "governance"
              ? titleCat
              : (String(row.category) as EventCategory);

          const resolved = resolveHeadlineGeography({
            title: nextTitle,
            description: nextSummary,
            currentLat: row.lat !== null ? Number(row.lat) : null,
            currentLng: row.lng !== null ? Number(row.lng) : null,
            currentLocationName: row.location_name ? String(row.location_name) : null,
            currentPrecision:
              (row.location_precision as
                | "exact"
                | "city"
                | "region"
                | "country"
                | null) ?? null,
            currentCountryIso3s: countryLinks,
            countryLookup,
            matchers,
          });

          const countriesDiffer =
            resolved.countryIso3s.length > 0 &&
            (resolved.countryIso3s.length !== countryLinks.length ||
              resolved.countryIso3s.some((iso) => !countryLinks.includes(iso)));

          const epistemicStatus =
            (String(row.epistemic_status ?? "unverified_report") as
              | "verified_fact"
              | "corroborated_report"
              | "unverified_report");
          const nextSeverity = computeImportanceScore({
            category: nextCategory,
            epistemicStatus,
            title: nextTitle,
            summary: nextSummary,
            countryCount:
              resolved.countryIso3s.length > 0
                ? resolved.countryIso3s.length
                : countryLinks.length,
            locationPrecision: resolved.locationPrecision,
          });

          const textChanged =
            nextTitle !== row.title ||
            nextSummary !== row.summary ||
            nextCategory !== row.category ||
            nextSeverity !== row.severity_level;
          const geoChanged =
            resolved.reanchored ||
            resolved.locationName !== row.location_name ||
            resolved.locationPrecision !== row.location_precision ||
            countriesDiffer;

          if (textChanged || geoChanged) {
            await supabase
              .from("events")
              .update({
                title: nextTitle,
                summary: nextSummary,
                category: nextCategory,
                severity_level: nextSeverity,
                lat: resolved.lat,
                lng: resolved.lng,
                location_name: resolved.locationName,
                location_precision: resolved.locationPrecision,
              })
              .eq("id", row.id);

            if (src?.id && nextTitle !== row.title) {
              await supabase
                .from("event_sources")
                .update({ original_title: nextTitle })
                .eq("id", src.id);
            }

            if (countriesDiffer) {
              await supabase
                .from("event_countries")
                .delete()
                .eq("event_id", row.id);
              await supabase.from("event_countries").upsert(
                resolved.countryIso3s.map((iso3) => ({
                  event_id: row.id,
                  country_iso3: iso3,
                  role: "actor",
                })),
                { onConflict: "event_id,country_iso3,role", ignoreDuplicates: true }
              );
            }
            legacyUpdated++;
          }
        })
      );
    }
  }

  return new Response(
    JSON.stringify({
      ok: feeds.length > 0,
      syncedAt: new Date().toISOString(),
      feeds,
      legacyUpdated,
      legacyRemoved,
      errors,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        Connection: "keep-alive",
      },
    }
  );
});
