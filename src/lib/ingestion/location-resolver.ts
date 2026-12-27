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
  ["New Delhi", "India", "IND", 28.6139, 77.209],
  ["Kolkata", "India", "IND", 22.5726, 88.3639],
  ["Mumbai", "India", "IND", 19.076, 72.8777],
  ["Beijing", "China", "CHN", 39.9042, 116.4074],
  ["Shanghai", "China", "CHN", 31.2304, 121.4737],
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
  ["Ottawa", "Canada", "CAN", 45.4215, -75.6972],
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

/**
 * Verifies GDELT/RSS coordinates against the article headline and lead sentence.
 * Re-anchors nodes when GDELT ActionGeo pinned a secondary/publisher location
 * (e.g., Antti Finland for Kyiv strikes, Faridabad India for BGB Bangladesh).
 */
export function resolveHeadlineGeography(
  input: ResolveGeographyInput
): ResolveGeographyOutput {
  const leadText = `${input.title} ${input.description.slice(0, 180)}`;
  const titleCountries = identifyCountriesAndEntities(input.title, input.matchers);
  const leadCountries = identifyCountriesAndEntities(leadText, input.matchers);
  const allCountries =
    leadCountries.length > 0 ? leadCountries : input.currentCountryIso3s;

  const cleanCurrentLoc = sanitizeLocationName(input.currentLocationName);
  const currentIso3 = inferLocationCountryIso3(cleanCurrentLoc, input.matchers);

  // Check city hits in title first, then lead sentence
  const titleCity = KNOWN_CITY_GAZETTEER.find((c) => c.pattern.test(input.title));
  const leadCity =
    titleCity ??
    KNOWN_CITY_GAZETTEER.find((c) =>
      c.pattern.test(input.description.slice(0, 160))
    );

  // 1. Direct city match in headline or lead that differs from current location's country
  if (leadCity && currentIso3 !== leadCity.iso3) {
    // Prefer city target if it appears in title OR in a clear action-location phrase
    const inTitleOrPrep =
      Boolean(titleCity) ||
      new RegExp(
        `(?:in|near|outside|to|at|from|of)\\s+${leadCity.name}`,
        "i"
      ).test(input.description.slice(0, 180));

    if (inTitleOrPrep) {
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

  // 2. If headline explicitly mentions countries, ensure pin is actually in one of them
  if (
    titleCountries.length > 0 &&
    (!currentIso3 || !titleCountries.includes(currentIso3))
  ) {
    // Prefer non-USA target when an international story mentions US + target country (e.g. "US base in Kuwait")
    const targetIso3 =
      titleCountries.find(
        (iso) =>
          iso !== "USA" &&
          new RegExp(`\\bin\\s+${input.countryByIso3.get(iso)?.name ?? iso}\\b`, "i").test(
            leadText
          )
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

    const country = input.countryByIso3.get(targetIso3);
    if (country) {
      return {
        lat: country.centroidLat,
        lng: country.centroidLng,
        locationName: country.name,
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
