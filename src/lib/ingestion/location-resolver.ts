import type { CountrySeedRecord } from "./types.ts";
import type { CountryMatcherEntry } from "./seed-reference.ts";
import { identifyCountriesInTitle } from "./normalize.ts";

export interface CityGazetteerEntry {
  name: string;
  countryName: string;
  iso3: string;
  lat: number;
  lng: number;
  pattern: RegExp;
}

const CITY_DEFS: Array<[string, string, string, number, number, string?]> = [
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
];

export const KNOWN_CITY_GAZETTEER: CityGazetteerEntry[] = CITY_DEFS.map(
  ([name, countryName, iso3, lat, lng, customPattern]) => ({
    name,
    countryName,
    iso3,
    lat,
    lng,
    pattern: new RegExp(
      customPattern ?? `\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
      "i"
    ),
  })
);

const REGION_DEFS: Array<[string, string, string, number, number, string?]> = [
  // India states & union territories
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
  // United States key states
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
  // China provinces / regions
  ["Guangdong", "China", "CHN", 23.379, 113.7633],
  ["Sichuan", "China", "CHN", 30.6517, 104.0759],
  ["Xinjiang", "China", "CHN", 41.1129, 85.2401],
  ["Tibet", "China", "CHN", 31.6927, 88.0924],
  ["Yunnan", "China", "CHN", 24.975, 101.487],
  ["Fujian", "China", "CHN", 26.0999, 119.2965],
  ["Zhejiang", "China", "CHN", 29.1416, 119.7889],
  ["Jiangsu", "China", "CHN", 32.9711, 119.455],
  ["Shandong", "China", "CHN", 36.3427, 118.1498],
  // Russia, Canada, Brazil, Australia sub-regions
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
];

export const KNOWN_REGION_GAZETTEER: CityGazetteerEntry[] = REGION_DEFS.map(
  ([name, countryName, iso3, lat, lng, customPattern]) => ({
    name,
    countryName,
    iso3,
    lat,
    lng,
    pattern: new RegExp(
      customPattern ?? `\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
      "i"
    ),
  })
);

/**
 * Clean national hubs (capitals) for genuinely country-only news across large
 * nations so national stories don't land on arbitrary geographic/border points
 * like (20, 77) near Washim for India or Kansas fields for the US.
 */
export const NATIONAL_HUB_COORDS: Record<string, { lat: number; lng: number }> = {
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

export function sanitizeLocationName(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/\?/g, "")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || null;
}

export function inferLocationCountryIso3(
  locationName: string | null,
  matchers: CountryMatcherEntry[]
): string | null {
  if (!locationName) return null;
  const parts = locationName
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const candidate = parts[parts.length - 1] ?? locationName;
  const matched = identifyCountriesInTitle(candidate, matchers);
  if (matched.length > 0) return matched[0];
  const fullMatched = identifyCountriesInTitle(locationName, matchers);
  return fullMatched[0] ?? null;
}

export function identifyCountriesAndEntities(
  text: string,
  matchers: CountryMatcherEntry[]
): string[] {
  const found = new Set(identifyCountriesInTitle(text, matchers));
  for (const city of KNOWN_CITY_GAZETTEER) {
    if (city.pattern.test(text)) {
      found.add(city.iso3);
    }
  }
  for (const region of KNOWN_REGION_GAZETTEER) {
    if (region.pattern.test(text)) {
      found.add(region.iso3);
    }
  }
  for (const ent of ENTITY_TO_ISO3) {
    if (ent.pattern.test(text)) {
      found.add(ent.iso3);
    }
  }
  return Array.from(found);
}

export interface ResolveGeographyInput {
  title: string;
  description: string;
  currentLat: number | null;
  currentLng: number | null;
  currentLocationName: string | null;
  currentLocationPrecision: "exact" | "city" | "region" | "country" | null;
  currentCountryIso3s: string[];
  countryByIso3: Map<string, CountrySeedRecord>;
  matchers: CountryMatcherEntry[];
}

export interface ResolveGeographyOutput {
  lat: number | null;
  lng: number | null;
  locationName: string | null;
  locationPrecision: "exact" | "city" | "region" | "country" | null;
  countryIso3s: string[];
  reanchored: boolean;
}

function hasPlaceEvidence(
  entry: CityGazetteerEntry,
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
  countryByIso3: Map<string, CountrySeedRecord>
): { lat: number; lng: number; name: string } | null {
  const country = countryByIso3.get(iso3);
  if (!country) return null;
  const hub = NATIONAL_HUB_COORDS[iso3];
  return {
    lat: hub ? hub.lat : country.centroidLat,
    lng: hub ? hub.lng : country.centroidLng,
    name: country.name,
  };
}

/**
 * Verifies GDELT/RSS coordinates against the article headline and lead preview.
 * Re-anchors mismatched ActionGeo pins, upgrades country-level centroids using
 * wire datelines or named cities/states, and normalizes genuinely national-only
 * events onto clean national hubs rather than rounded border coordinates.
 */
export function resolveHeadlineGeography(
  input: ResolveGeographyInput
): ResolveGeographyOutput {
  const leadDesc = input.description.slice(0, 200);
  const leadText = `${input.title} ${leadDesc}`;
  const titleCountries = identifyCountriesAndEntities(input.title, input.matchers);
  const leadCountries = identifyCountriesAndEntities(leadText, input.matchers);
  const allCountries =
    leadCountries.length > 0 ? leadCountries : input.currentCountryIso3s;

  const cleanCurrentLoc = sanitizeLocationName(input.currentLocationName);
  const currentIso3 = inferLocationCountryIso3(cleanCurrentLoc, input.matchers);
  const isCountryOnly = input.currentLocationPrecision === "country";

  const titleCity = KNOWN_CITY_GAZETTEER.find((c) => c.pattern.test(input.title));
  const leadCity =
    titleCity ??
    KNOWN_CITY_GAZETTEER.find((c) => c.pattern.test(leadDesc));

  // 1. Direct city upgrade: cross-country mismatch, country-precision upgrade (incl. wire datelines),
  // or same-country headline city mismatch (e.g., "PM Modi In Delhi" pinned to Mumbai)
  if (leadCity) {
    const { matchedInTitle, matchedStrongInLead } = hasPlaceEvidence(
      leadCity,
      input.title,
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

  // 2. State / province breakdown for multi-region countries (e.g. Assam vs Maharashtra)
  const titleRegion = KNOWN_REGION_GAZETTEER.find((r) => r.pattern.test(input.title));
  const leadRegion =
    titleRegion ??
    KNOWN_REGION_GAZETTEER.find((r) => r.pattern.test(leadDesc));

  if (leadRegion) {
    const { matchedInTitle, matchedStrongInLead } = hasPlaceEvidence(
      leadRegion,
      input.title,
      leadDesc
    );
    const currentRegionHit = KNOWN_REGION_GAZETTEER.find(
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

  // 3. If headline explicitly mentions countries, ensure pin is actually in one of them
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
          new RegExp(
            `\\bin\\s+${input.countryByIso3.get(iso)?.name ?? iso}\\b`,
            "i"
          ).test(leadText)
      ) ??
      titleCountries.find((iso) => iso !== "USA") ??
      titleCountries[0];

    const cityForTarget = KNOWN_CITY_GAZETTEER.find(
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

    const regionForTarget = KNOWN_REGION_GAZETTEER.find(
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

    const hub = getNationalCoords(targetIso3, input.countryByIso3);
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

  // 4. Normalize raw rounded GDELT country-level centroids (e.g. India 20,77 -> New Delhi hub)
  if (isCountryOnly && currentIso3) {
    const hub = getNationalCoords(currentIso3, input.countryByIso3);
    if (
      hub &&
      (input.currentLat === null ||
        input.currentLng === null ||
        Math.abs(input.currentLat - hub.lat) > 0.05 ||
        Math.abs(input.currentLng - hub.lng) > 0.05)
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
    lat: input.currentLat,
    lng: input.currentLng,
    locationName: cleanCurrentLoc,
    locationPrecision: input.currentLocationPrecision,
    countryIso3s: allCountries,
    reanchored: cleanCurrentLoc !== input.currentLocationName,
  };
}
