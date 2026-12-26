import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CountrySeedRecord, SourceSeedRecord } from "./types.ts";

interface NaturalEarthFeature {
  properties?: Record<string, unknown>;
}

interface NaturalEarthCollection {
  features?: NaturalEarthFeature[];
}

export interface CountryMatcherEntry {
  iso3: string;
  patterns: RegExp[];
}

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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function asCleanString(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === "-99") return null;
  return trimmed;
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

/**
 * Reads Natural Earth 110m sovereign features into normalized DB seed rows
 * and conservative title-matching patterns.
 */
export function loadCountryReferenceData(
  geoJsonPath = resolve(process.cwd(), "public/geo/countries-110m.geojson")
): {
  seeds: CountrySeedRecord[];
  matchers: CountryMatcherEntry[];
} {
  const rawText = readFileSync(geoJsonPath, "utf8");
  const parsed = JSON.parse(rawText) as NaturalEarthCollection;
  const features = parsed.features ?? [];

  const seeds: CountrySeedRecord[] = [];
  const seenIso3 = new Set<string>();
  const matchers: CountryMatcherEntry[] = [];

  for (const feature of features) {
    const props = feature.properties ?? {};
    const iso3 =
      asCleanString(props.ISO_A3) ??
      asCleanString(props.ISO_A3_EH) ??
      asCleanString(props.ADM0_A3);
    const iso2 =
      asCleanString(props.ISO_A2) ?? asCleanString(props.ISO_A2_EH) ?? "--";
    const name = asCleanString(props.NAME);
    const officialName =
      asCleanString(props.NAME_LONG) ?? asCleanString(props.FORMAL_EN) ?? name;
    const region = asCleanString(props.REGION_UN) ?? "Other";
    const subregion = asCleanString(props.SUBREGION);
    const centroidLat = asFiniteNumber(props.LABEL_Y) ?? 0;
    const centroidLng = asFiniteNumber(props.LABEL_X) ?? 0;

    if (!iso3 || iso3.length !== 3 || !name || !officialName) continue;
    if (seenIso3.has(iso3)) continue;
    seenIso3.add(iso3);

    seeds.push({
      iso3,
      iso2: iso2.slice(0, 2),
      name,
      officialName,
      region,
      subregion,
      centroidLat,
      centroidLng,
    });

    const terms = new Set<string>();
    const hasCustomAliases = Boolean(CURATED_COUNTRY_ALIASES[iso3]);
    if (name.length >= 4 && (!hasCustomAliases || iso3 !== "COG")) {
      terms.add(name);
    }
    if (officialName.length >= 4) terms.add(officialName);
    for (const alias of CURATED_COUNTRY_ALIASES[iso3] ?? []) {
      terms.add(alias);
    }

    const patterns = Array.from(terms).map((term) => {
      const escaped = escapeRegex(term);
      // Avoid requiring \b after trailing dot (e.g., "U.S.")
      const endsWithWordChar = /\w$/.test(term);
      return new RegExp(
        endsWithWordChar ? `\\b${escaped}\\b` : `\\b${escaped}(?!\\w)`,
        "i"
      );
    });

    if (patterns.length > 0) {
      matchers.push({ iso3, patterns });
    }
  }

  return { seeds, matchers };
}

export const GDELT_SOURCE_RECORD: SourceSeedRecord = {
  name: "GDELT Project DOC 2.0",
  organization: "The GDELT Project",
  base_url: "https://api.gdeltproject.org/api/v2/doc/doc",
  license_type: "Open Data (Attribution)",
  attribution_text:
    "Event discovery metadata retrieved from The GDELT Project DOC 2.0 API. Single-source news items require independent verification.",
  reliability_tier: "news_aggregator",
};

export const GDELT_V2_EVENTS_SOURCE_RECORD: SourceSeedRecord = {
  name: "GDELT Project v2 Events",
  organization: "The GDELT Project",
  base_url: "https://data.gdeltproject.org/gdeltv2/lastupdate.txt",
  license_type: "Open Data (Attribution)",
  attribution_text:
    "Automated geolocated event stream from The GDELT Project v2 15-minute export feed. Single-source media items require corroboration.",
  reliability_tier: "news_aggregator",
};

export const UN_NEWS_SOURCE_RECORD: SourceSeedRecord = {
  name: "UN News",
  organization: "United Nations",
  base_url: "https://news.un.org/feed/subscribe/en/news/all/rss.xml",
  license_type: "UN Open Data / Attribution",
  attribution_text:
    "Official United Nations News dispatches preserving original UN story links and publication timestamps.",
  reliability_tier: "multilateral",
};

export const UN_COMTRADE_SOURCE_RECORD: SourceSeedRecord = {
  name: "UN Comtrade",
  organization: "United Nations Statistics Division",
  base_url: "https://comtradeplus.un.org/",
  license_type: "UN Open Data (Attribution)",
  attribution_text:
    "Official bilateral merchandise trade statistics by Harmonized System (HS) commodity code from UN Comtrade.",
  reliability_tier: "multilateral",
};

export const WORLD_BANK_SOURCE_RECORD: SourceSeedRecord = {
  name: "World Bank WDI",
  organization: "The World Bank",
  base_url: "https://data.worldbank.org/",
  license_type: "CC BY 4.0",
  attribution_text:
    "World Development Indicators open macroeconomic and energy trade statistics from The World Bank.",
  reliability_tier: "multilateral",
};

export const OWID_ENERGY_SOURCE_RECORD: SourceSeedRecord = {
  name: "Our World in Data Energy",
  organization: "Our World in Data",
  base_url: "https://ourworldindata.org/energy",
  license_type: "CC BY 4.0",
  attribution_text:
    "Primary energy supply datasets compiled by Our World in Data from the Energy Institute Statistical Review and EIA.",
  reliability_tier: "academic_ngo",
};

export const USGS_EARTHQUAKE_SOURCE_RECORD: SourceSeedRecord = {
  name: "USGS Earthquake Hazards",
  organization: "U.S. Geological Survey",
  base_url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson",
  license_type: "Public Domain",
  attribution_text:
    "Official real-time M4.5+ seismic event feed from the U.S. Geological Survey Earthquake Hazards Program.",
  reliability_tier: "primary_official",
};

export const NASA_EONET_SOURCE_RECORD: SourceSeedRecord = {
  name: "NASA EONET",
  organization: "NASA Earth Observatory",
  base_url: "https://eonet.gsfc.nasa.gov/api/v3/events",
  license_type: "Public Domain / Open Data",
  attribution_text:
    "Official NASA Earth Observatory Natural Event Tracker (EONET v3) telemetry for severe storms, volcanoes, and major wildfires.",
  reliability_tier: "primary_official",
};

export const GDACS_ALERT_SOURCE_RECORD: SourceSeedRecord = {
  name: "GDACS Alerts",
  organization: "United Nations & European Commission (GDACS)",
  base_url: "https://www.gdacs.org/xml/rss.xml",
  license_type: "Public Domain",
  attribution_text:
    "Joint UN & European Commission Global Disaster Alert and Coordination System (GDACS) humanitarian impact notifications.",
  reliability_tier: "multilateral",
};
