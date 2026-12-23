import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { canonicalizeArticleUrl } from "./normalize.ts";
import type { NormalizedGdeltArticle } from "./types.ts";
import type { EventCategory } from "../../types/kosmos.ts";

const LAST_UPDATE_URL = "https://data.gdeltproject.org/gdeltv2/lastupdate.txt";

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
  return cleaned
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Extracts the first entry from a PKZIP buffer using Node's built-in zlib.
 */
export function unzipSingleCsvBuffer(zipBuffer: Buffer): string {
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const eocdOffset = zipBuffer.lastIndexOf(eocdSig);
  if (eocdOffset === -1) {
    throw new Error("Invalid ZIP archive: End of Central Directory not found");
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

export interface FetchGdeltV2Options {
  maxRecords?: number;
  validIso3Set: Set<string>;
  timeoutMs?: number;
}

export async function fetchNormalizedGdeltV2Events(
  options: FetchGdeltV2Options
): Promise<NormalizedGdeltArticle[]> {
  const maxRecords = Math.min(Math.max(options.maxRecords ?? 25, 1), 100);
  const timeoutMs = options.timeoutMs ?? 20000;

  const lastUpdateRes = await fetch(LAST_UPDATE_URL, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!lastUpdateRes.ok) {
    throw new Error(
      `Failed to fetch GDELT lastupdate.txt: HTTP ${lastUpdateRes.status}`
    );
  }

  const manifest = await lastUpdateRes.text();
  const exportLine = manifest
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/)[2])
    .find((url) => Boolean(url && url.endsWith(".export.CSV.zip")));

  if (!exportLine) {
    throw new Error("GDELT lastupdate.txt did not contain an .export.CSV.zip URL");
  }

  const secureExportUrl = exportLine.replace(/^http:\/\//i, "https://");
  const zipRes = await fetch(secureExportUrl, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!zipRes.ok) {
    throw new Error(
      `Failed to download GDELT export archive: HTTP ${zipRes.status}`
    );
  }

  const zipBuf = Buffer.from(await zipRes.arrayBuffer());
  const csvText = unzipSingleCsvBuffer(zipBuf);
  const retrievedAt = new Date();
  const parsed = parseGdeltV2CsvRows(
    csvText,
    options.validIso3Set,
    retrievedAt,
    maxRecords
  );

  // Enrich live ingested rows with public <head> title/description or lead excerpt
  const enriched = await enrichEventsWithHeadMetadata(parsed);
  return enriched;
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

export function deriveHeadlineFromUrl(rawUrl: string): string | null {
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
  return title
    .replace(/\s+[|\-–—]\s+[^|\-–—]{2,40}$/, "")
    .trim();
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

async function enrichEventsWithHeadMetadata(
  items: NormalizedGdeltArticle[]
): Promise<NormalizedGdeltArticle[]> {
  const verified: NormalizedGdeltArticle[] = [];
  await Promise.allSettled(
    items.map(async (item) => {
      try {
        const res = await fetch(item.originalUrl, {
          headers: {
            Accept: "text/html,application/xhtml+xml",
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          },
          signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return;
        const reader = res.body?.getReader();
        if (!reader) return;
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

        const { title, description } = extractHeadMeta(htmlChunk);
        if (!description) return;
        if (title) {
          item.title = title.slice(0, 500);
        }
        const deck =
          description.length > 260
            ? `${description.slice(0, 257)}...`
            : description;
        item.summary = item.locationName ? `${deck} (${item.locationName})` : deck;
        verified.push(item);
      } catch {
        // Skip hosts that block or fail summary extraction
      }
    })
  );
  return verified;
}

const NON_GEOPOLITICAL_URL_PATTERN =
  /\/(sports|nba|nfl|mlb|nhl|soccer|football|comics|food-drink|recipes|vacations|lifestyle|entertainment|celebrity|horoscope|obituaries)\/|(missing-man|nightclub|car-crash|fatal-crash|robbery|homicide|murder-trial|lottery-winner|tightrope|clint-eastwood|halfway-house|handgun-ban|chatgpt-claims|sci-fi-books|jacky-liang|hate-crime|sheriff-pleads)/i;

const GEOPOLITICAL_URL_HINT_PATTERN =
  /(diplom|treaty|summit|sanction|tariff|trade|election|parliament|president|minister|ceasefire|war-crime|shelling|military|border|nato|un-|united-nations|g20|brics|asean|security|conflict|nuclear|energy|oil|lng|pipeline|crisis|refugee|humanitarian|protest|coup|rail-link|rare-earth|chip-curb|export|visa|defence|defense)/i;

export function parseGdeltV2CsvRows(
  csvText: string,
  validIso3Set: Set<string>,
  retrievedAt: Date,
  maxRecords: number
): NormalizedGdeltArticle[] {
  const results: NormalizedGdeltArticle[] = [];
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
    // Require at least one recognized state actor to filter non-geopolitical trivia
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
    const precision = locationName.includes(",") ? "city" : "country";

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
      publisherCountry: null,
      occurredAt: publishedAt,
      publishedAt,
      fetchedAt: retrievedAt,
      lat,
      lng,
      locationName,
      locationPrecision: precision,
      category: cameoInfo.category,
      epistemicStatus: "unverified_report",
      isSimulated: false,
      countryIso3s: linkedIso3s,
    });
  }

  return results;
}
