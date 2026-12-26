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
  locationPrecision: "exact" | "city" | "country" | null;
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

const GEOPOLITICAL_URL_HINT_PATTERN =
  /(diplom|treaty|summit|sanction|tariff|trade|election|parliament|president|minister|ceasefire|war-crime|shelling|military|border|nato|un-|united-nations|g20|brics|asean|security|conflict|nuclear|energy|oil|lng|pipeline|crisis|refugee|humanitarian|protest|coup|rail-link|rare-earth|chip-curb|export|visa|defence|defense)/i;

const CATEGORY_RULES: Array<{ category: EventCategory; pattern: RegExp }> = [
  {
    category: "conflict",
    pattern:
      /\b(airstrike|airstrikes|ceasefire|artillery|shelling|clashes|troops|offensive|missile|drone strike|invasion|insurgent|fighting|bombardment)\b/i,
  },
  {
    category: "election",
    pattern:
      /\b(election|elections|ballot|referendum|runoff|polling|voter|voters|presidential vote|parliamentary vote)\b/i,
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
      /\b(summit|treaty|bilateral|ambassador|foreign minister|envoy|diplomatic|peace talks|negotiations|accord|memorandum)\b/i,
  },
];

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
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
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

function extractLeadParagraph(html: string): string | null {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const matches = withoutScripts.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi);
  for (const m of matches) {
    const text = decodeBasicHtml(m[1].replace(/<[^>]+>/g, " "));
    if (text.length < 70) continue;
    if (
      /\b(cookie|subscribe|sign in|log in|all rights reserved|javascript|featured\s+lebanon|share:\s*$)/i.test(
        text
      )
    ) {
      continue;
    }
    if (text.length <= 260) return text;
    const sentenceCut = text.slice(0, 260).lastIndexOf(". ");
    return sentenceCut > 90
      ? text.slice(0, sentenceCut + 1)
      : `${text.slice(0, 257)}...`;
  }
  return null;
}

function extractHeadMeta(htmlHead: string): {
  title: string | null;
  description: string | null;
} {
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
  if (
    description &&
    /\b(enable javascript|cookies|subscribe to read|cloudflare)\b/i.test(
      description
    )
  ) {
    description = null;
  }

  if (!description) {
    description = extractLeadParagraph(htmlHead);
  }

  return { title, description };
}

async function fetchArticleHeadMeta(url: string): Promise<{
  title: string | null;
  description: string | null;
}> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return { title: null, description: null };
    const reader = res.body?.getReader();
    if (!reader) return { title: null, description: null };
    let htmlChunk = "";
    const decoder = new TextDecoder();
    while (htmlChunk.length < 130000) {
      const { done, value } = await reader.read();
      if (done) break;
      htmlChunk += decoder.decode(value, { stream: true });
      if (
        htmlChunk.includes("</head>") &&
        /og:description|name=["']description["']/i.test(htmlChunk)
      ) {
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
  items: NormalizedFeedItem[]
): Promise<NormalizedFeedItem[]> {
  const verified: NormalizedFeedItem[] = [];
  await Promise.allSettled(
    items.map(async (item) => {
      const { title, description } = await fetchArticleHeadMeta(item.originalUrl);
      if (!description) return;
      if (title) item.title = title.slice(0, 500);
      const deck =
        description.length > 260
          ? `${description.slice(0, 257)}...`
          : description;
      item.summary = item.locationName ? `${deck} (${item.locationName})` : deck;
      verified.push(item);
    })
  );
  return verified;
}

async function fetchGdeltV2Items(
  validIso3Set: Set<string>,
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
      locationPrecision: locationName.includes(",") ? "city" : "country",
      category: cameoInfo.category,
      epistemicStatus: "unverified_report",
      countryIso3s: linkedIso3s,
    });
  }

  return await enrichItemsHeadMeta(results);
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
    .select("iso3, name, official_name");
  if (countryErr) {
    return new Response(
      JSON.stringify({ error: `Failed to load countries: ${countryErr.message}` }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  const validIso3Set = new Set<string>();
  const matchers: Array<{ iso3: string; patterns: RegExp[] }> = [];
  for (const row of countryRows ?? []) {
    const iso3 = String(row.iso3 ?? "").toUpperCase();
    if (iso3.length !== 3) continue;
    validIso3Set.add(iso3);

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

        const { data: evtRow, error: evtErr } = await supabase
          .from("events")
          .insert({
            title: item.title,
            summary: item.summary,
            category: item.category,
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

  const feedRuns: Array<{
    label: string;
    source: SourceSeedRecord;
    promise: Promise<NormalizedFeedItem[]>;
  }> = [
    {
      label: "GDELT v2",
      source: GDELT_V2_SOURCE,
      promise: fetchGdeltV2Items(validIso3Set, 45),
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
  // Enrich any existing rows lacking a genuine news summary or containing raw HTML entities
  let legacyUpdated = 0;
  let legacyRemoved = 0;
  const { data: legacyRows } = await supabase
    .from("events")
    .select(
      "id, title, summary, location_name, event_sources ( id, original_url, publisher_domain )"
    )
    .or(
      "summary.like.Geopolitical report%,summary.like.%reported by %,summary.like.Automated GDELT v2%,title.like.Article %,title.like.%&#%"
    )
    .limit(60);

  if (legacyRows && legacyRows.length > 0) {
    await Promise.allSettled(
      legacyRows.map(async (row) => {
        const srcList = Array.isArray(row.event_sources)
          ? row.event_sources
          : [];
        const src = srcList[0] as
          | { id?: string; original_url?: string; publisher_domain?: string }
          | undefined;
        const url = src?.original_url;

        if (
          (url && NON_GEOPOLITICAL_URL_PATTERN.test(url)) ||
          /^Police\s+—/i.test(String(row.title ?? "")) ||
          /\b(tightrope|sci-fi|handgun ban|therapist|halfway house|hate crime|sheriff pleads|assisted suicide)\b/i.test(
            String(row.title ?? "")
          )
        ) {
          await supabase.from("events").delete().eq("id", row.id);
          legacyRemoved++;
          return;
        }

        const slugTitle = deriveHeadlineFromUrl(url ?? "");
        let nextTitle = cleanPublisherSuffix(
          decodeBasicHtml(slugTitle ?? String(row.title))
        );
        let nextSummary = String(row.summary);

        if (url) {
          const headMeta = await fetchArticleHeadMeta(url);
          if (headMeta.title) nextTitle = headMeta.title.slice(0, 500);
          if (headMeta.description) {
            const deck =
              headMeta.description.length > 260
                ? `${headMeta.description.slice(0, 257)}...`
                : headMeta.description;
            nextSummary = row.location_name
              ? `${deck} (${row.location_name})`
              : deck;
          }
        }

        const stillGeneric =
          /^Geopolitical report/i.test(nextSummary) ||
          /reported by [a-z0-9.-]+\.$/i.test(nextSummary);

        if (stillGeneric) {
          await supabase.from("events").delete().eq("id", row.id);
          legacyRemoved++;
          return;
        }

        await supabase
          .from("events")
          .update({ title: nextTitle, summary: nextSummary })
          .eq("id", row.id);
        if (src?.id) {
          await supabase
            .from("event_sources")
            .update({ original_title: nextTitle })
            .eq("id", src.id);
        }
        legacyUpdated++;
      })
    );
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
