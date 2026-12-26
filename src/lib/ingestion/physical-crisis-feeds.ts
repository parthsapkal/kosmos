import { createHash } from "node:crypto";
import { canonicalizeArticleUrl, identifyCountriesInTitle } from "./normalize.ts";
import type { CountryMatcherEntry } from "./seed-reference.ts";
import type { NormalizedGdeltArticle } from "./types.ts";

const USGS_M45_WEEK_URL =
  "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson";
const NASA_EONET_OPEN_URL =
  "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=40";
const GDACS_RSS_URL = "https://www.gdacs.org/xml/rss.xml";

interface UsgsFeatureRaw {
  id?: unknown;
  properties?: {
    mag?: unknown;
    place?: unknown;
    time?: unknown;
    url?: unknown;
    title?: unknown;
    status?: unknown;
    tsunami?: unknown;
    sig?: unknown;
  };
  geometry?: {
    coordinates?: unknown;
  };
}

interface NasaEonetEventRaw {
  id?: unknown;
  title?: unknown;
  description?: unknown;
  link?: unknown;
  categories?: Array<{ id?: unknown; title?: unknown }>;
  sources?: Array<{ id?: unknown; url?: unknown }>;
  geometry?: Array<{
    date?: unknown;
    type?: unknown;
    coordinates?: unknown;
    magnitudeValue?: unknown;
    magnitudeUnit?: unknown;
  }>;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function extractXmlTag(block: string, tag: string): string | null {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(
    `<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`,
    "i"
  ).exec(block);
  if (!match) return null;
  const cleaned = decodeXmlEntities(match[1])
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

export function parseUsgsGeoJson(
  payload: unknown,
  countryMatchers: CountryMatcherEntry[],
  retrievedAt: Date,
  maxRecords = 40
): NormalizedGdeltArticle[] {
  if (!payload || typeof payload !== "object") return [];
  const features = (payload as { features?: unknown }).features;
  if (!Array.isArray(features)) return [];

  const results: NormalizedGdeltArticle[] = [];
  for (const raw of features as UsgsFeatureRaw[]) {
    if (results.length >= maxRecords) break;
    const props = raw.properties;
    const coords = Array.isArray(raw.geometry?.coordinates)
      ? raw.geometry.coordinates
      : null;
    if (!props || !coords || coords.length < 2) continue;

    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    const depthKm = coords.length >= 3 ? Number(coords[2]) : null;
    const mag = Number(props.mag);
    const timeMs = Number(props.time);

    if (
      !Number.isFinite(lng) ||
      !Number.isFinite(lat) ||
      lng < -180 ||
      lng > 180 ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(mag) ||
      !Number.isFinite(timeMs)
    ) {
      continue;
    }

    const rawUrl = typeof props.url === "string" ? props.url : "";
    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(rawUrl);
    } catch {
      continue;
    }

    const idPart =
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : createHash("sha256").update(canonicalUrl).digest("hex").slice(0, 16);
    const externalKey = `usgs-eq:${idPart}`;
    const place =
      typeof props.place === "string" && props.place.trim()
        ? props.place.trim()
        : "Global seismic region";
    const title =
      typeof props.title === "string" && props.title.trim()
        ? props.title.trim()
        : `M ${mag.toFixed(1)} Earthquake — ${place}`;
    const occurredAt = new Date(timeMs);
    if (Number.isNaN(occurredAt.getTime())) continue;

    const depthText =
      depthKm !== null && Number.isFinite(depthKm)
        ? ` at ${depthKm.toFixed(1)} km depth`
        : "";
    const sig = Number.isFinite(Number(props.sig)) ? Number(props.sig) : null;
    const status = typeof props.status === "string" ? props.status : "reviewed";
    const tsunamiNote =
      Number(props.tsunami) === 1 ? " Tsunami alert issued." : "";

    const summary = `Magnitude ${mag.toFixed(1)} earthquake recorded${depthText} near ${place}. USGS telemetry status: ${status}${sig !== null ? ` (significance ${sig})` : ""}.${tsunamiNote}`;

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary: summary.slice(0, 320),
      originalUrl: canonicalUrl,
      publisherDomain: "earthquake.usgs.gov",
      language: "English",
      publisherCountry: "United States",
      occurredAt,
      publishedAt: occurredAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName: place.slice(0, 200),
      locationPrecision: "exact",
      category: "disaster",
      epistemicStatus: "verified_fact",
      isSimulated: false,
      countryIso3s: identifyCountriesInTitle(place, countryMatchers),
    });
  }

  return results;
}

export function parseNasaEonetJson(
  payload: unknown,
  countryMatchers: CountryMatcherEntry[],
  retrievedAt: Date,
  maxRecords = 20
): NormalizedGdeltArticle[] {
  if (!payload || typeof payload !== "object") return [];
  const events = (payload as { events?: unknown }).events;
  if (!Array.isArray(events)) return [];

  const results: NormalizedGdeltArticle[] = [];
  for (const evt of events as NasaEonetEventRaw[]) {
    if (results.length >= maxRecords) break;
    const title = typeof evt.title === "string" ? evt.title.trim() : "";
    const id = typeof evt.id === "string" ? evt.id.trim() : "";
    if (!title || !id) continue;

    // Exclude routine prescribed maintenance burns so map highlights genuine hazards
    if (/prescribed\s+fire|\brx\b/i.test(title)) continue;

    const geomList = Array.isArray(evt.geometry) ? evt.geometry : [];
    const latestGeom = [...geomList]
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
    if (
      !Number.isFinite(lng) ||
      !Number.isFinite(lat) ||
      lng < -180 ||
      lng > 180 ||
      lat < -90 ||
      lat > 90
    ) {
      continue;
    }

    const occurredAt =
      typeof latestGeom.date === "string"
        ? new Date(latestGeom.date)
        : retrievedAt;
    if (Number.isNaN(occurredAt.getTime())) continue;

    const sourceUrlCandidate =
      (Array.isArray(evt.sources) && typeof evt.sources[0]?.url === "string"
        ? evt.sources[0].url
        : null) ??
      (typeof evt.link === "string" ? evt.link : null);

    if (!sourceUrlCandidate) continue;
    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(sourceUrlCandidate);
    } catch {
      continue;
    }

    const catTitle =
      Array.isArray(evt.categories) &&
      typeof evt.categories[0]?.title === "string"
        ? evt.categories[0].title.trim()
        : "Natural Hazard";

    const magVal = Number(latestGeom.magnitudeValue);
    const magUnit =
      typeof latestGeom.magnitudeUnit === "string"
        ? latestGeom.magnitudeUnit.trim()
        : "";
    const magText =
      Number.isFinite(magVal) && magUnit
        ? ` Latest observed intensity: ${magVal} ${magUnit}.`
        : "";

    const rawDesc =
      typeof evt.description === "string" && evt.description.trim()
        ? evt.description.trim()
        : `Active ${catTitle.toLowerCase()} tracked by NASA Earth Observatory Natural Event Tracker near ${lat.toFixed(1)}°, ${lng.toFixed(1)}°.`;

    const summary = `${rawDesc}${magText}`.trim().slice(0, 320);
    const externalKey = `nasa-eonet:${id}`;
    const publisherDomain = new URL(canonicalUrl).hostname.replace(
      /^www\./i,
      ""
    );

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary,
      originalUrl: canonicalUrl,
      publisherDomain,
      language: "English",
      publisherCountry: "United States",
      occurredAt,
      publishedAt: occurredAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName: title.slice(0, 180),
      locationPrecision: "exact",
      category: "disaster",
      epistemicStatus: "verified_fact",
      isSimulated: false,
      countryIso3s: identifyCountriesInTitle(title, countryMatchers),
    });
  }

  return results;
}

export function parseGdacsRssXml(
  xml: string,
  countryMatchers: CountryMatcherEntry[],
  retrievedAt: Date,
  maxRecords = 35
): NormalizedGdeltArticle[] {
  const results: NormalizedGdeltArticle[] = [];
  const items = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);

  for (const match of items) {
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

    const latStr = extractXmlTag(block, "geo:lat");
    const lngStr = extractXmlTag(block, "geo:long");
    const georssPoint = extractXmlTag(block, "georss:point");

    let lat: number | null = latStr ? Number(latStr) : null;
    let lng: number | null = lngStr ? Number(lngStr) : null;
    if (
      (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) &&
      georssPoint
    ) {
      const parts = georssPoint.trim().split(/\s+/);
      if (parts.length >= 2) {
        lat = Number(parts[0]);
        lng = Number(parts[1]);
      }
    }

    if (
      lat === null ||
      lng === null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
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

    const isHumanitarianImpact =
      /red|orange/i.test(alertLevel) ||
      /^(FL|TC|DR)$/i.test(eventType) ||
      /\b(affected|million|displaced|humanitarian|casualt)\b/i.test(
        `${title} ${description ?? ""}`
      );

    const countryText = [countryName, title].filter(Boolean).join(" ");
    const countryIso3s = identifyCountriesInTitle(countryText, countryMatchers);
    const summary = description
      ? `${description.slice(0, 280)}${description.length > 280 ? "..." : ""}`
      : `${title}. UN & European Commission GDACS alert.`;

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary,
      originalUrl: canonicalUrl,
      publisherDomain: "gdacs.org",
      language: "English",
      publisherCountry: null,
      occurredAt,
      publishedAt: occurredAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName: countryName ?? null,
      locationPrecision: lat !== null && lng !== null ? "exact" : "country",
      category: isHumanitarianImpact ? "humanitarian" : "disaster",
      epistemicStatus: "corroborated_report",
      isSimulated: false,
      countryIso3s,
    });
  }

  return results;
}

export async function fetchNormalizedUsgsEarthquakes(
  countryMatchers: CountryMatcherEntry[],
  maxRecords = 40
): Promise<NormalizedGdeltArticle[]> {
  const res = await fetch(USGS_M45_WEEK_URL, {
    headers: { Accept: "application/json", "User-Agent": "KOSMOS-Geopolitics/1.0" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
  const json = (await res.json()) as unknown;
  return parseUsgsGeoJson(json, countryMatchers, new Date(), maxRecords);
}

export async function fetchNormalizedNasaEonetEvents(
  countryMatchers: CountryMatcherEntry[],
  maxRecords = 20
): Promise<NormalizedGdeltArticle[]> {
  const res = await fetch(NASA_EONET_OPEN_URL, {
    headers: { Accept: "application/json", "User-Agent": "KOSMOS-Geopolitics/1.0" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`NASA EONET HTTP ${res.status}`);
  const json = (await res.json()) as unknown;
  return parseNasaEonetJson(json, countryMatchers, new Date(), maxRecords);
}

export async function fetchNormalizedGdacsAlerts(
  countryMatchers: CountryMatcherEntry[],
  maxRecords = 35
): Promise<NormalizedGdeltArticle[]> {
  const res = await fetch(GDACS_RSS_URL, {
    headers: { Accept: "application/rss+xml, application/xml, text/xml", "User-Agent": "KOSMOS-Geopolitics/1.0" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`GDACS RSS HTTP ${res.status}`);
  const xml = await res.text();
  return parseGdacsRssXml(xml, countryMatchers, new Date(), maxRecords);
}
