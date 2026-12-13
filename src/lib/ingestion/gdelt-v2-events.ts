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

  return parseGdeltV2CsvRows(
    csvText,
    options.validIso3Set,
    retrievedAt,
    maxRecords
  );
}

const NON_GEOPOLITICAL_URL_PATTERN =
  /\/(sports|nba|nfl|mlb|nhl|soccer|football|comics|food-drink|recipes|vacations|lifestyle|entertainment|celebrity|horoscope|obituaries)\//i;

const GEOPOLITICAL_URL_HINT_PATTERN =
  /(diplom|treaty|summit|sanction|tariff|trade|election|parliament|president|minister|ceasefire|war-crime|shelling|military|border|nato|un-|united-nations|g20|brics|asean|security|conflict|nuclear|energy|oil|pipeline|crisis|refugee|humanitarian|protest|coup|rail-link)/i;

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
    const isHighSignalConflict = ["15", "16", "17", "18", "19", "20"].includes(
      rootCode
    );
    if (
      !isBilateral &&
      !isHighSignalConflict &&
      !GEOPOLITICAL_URL_HINT_PATTERN.test(rawUrl)
    ) {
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
    const actorsLabel = [actor1Name, actor2Name].filter(Boolean).join(" — ");

    const title = actorsLabel
      ? `${actorsLabel}: ${cameoInfo.label} (${locationName})`
      : `${cameoInfo.label} in ${locationName}`;

    const urlHash = createHash("sha256").update(canonicalUrl).digest("hex");
    const externalKey = `gdelt-v2:${urlHash.slice(0, 32)}`;
    const precision = locationName.includes(",") ? "city" : "country";

    results.push({
      externalId: externalKey,
      externalItemId: externalKey,
      title: title.slice(0, 500),
      summary: `Automated GDELT v2 CAMEO event (${cameoInfo.label}) geolocated near ${locationName}, linked to ${domain}. Single-source media report requiring corroboration.`,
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
