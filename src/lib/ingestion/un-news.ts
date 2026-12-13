import { createHash } from "node:crypto";
import {
  canonicalizeArticleUrl,
  classifyGdeltTitleCategory,
  identifyCountriesInTitle,
} from "./normalize.ts";
import type { CountryMatcherEntry } from "./seed-reference.ts";
import type { NormalizedGdeltArticle } from "./types.ts";

const UN_NEWS_RSS_URL = "https://news.un.org/feed/subscribe/en/news/all/rss.xml";

function decodeEntities(text: string): string {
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
  const cleaned = decodeEntities(match[1])
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

export function parseUnNewsRssXml(
  xml: string,
  countryMatchers: CountryMatcherEntry[],
  retrievedAt: Date,
  maxRecords = 20
): NormalizedGdeltArticle[] {
  const results: NormalizedGdeltArticle[] = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);

  for (const match of itemMatches) {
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
    const matchedCountries = identifyCountriesInTitle(title, countryMatchers);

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
      publisherCountry: null,
      occurredAt: publishedAt,
      publishedAt,
      fetchedAt: retrievedAt,
      lat: null,
      lng: null,
      locationName: null,
      locationPrecision: null,
      category: classifyGdeltTitleCategory(
        `${title} ${description ?? ""}`
      ),
      epistemicStatus: "corroborated_report",
      isSimulated: false,
      countryIso3s: matchedCountries,
    });
  }

  return results;
}

export async function fetchNormalizedUnNewsItems(
  countryMatchers: CountryMatcherEntry[],
  maxRecords = 15,
  timeoutMs = 15000
): Promise<NormalizedGdeltArticle[]> {
  const res = await fetch(UN_NEWS_RSS_URL, {
    headers: {
      Accept: "application/rss+xml, application/xml, text/xml",
      "User-Agent": "KOSMOS-Intelligence-Ingestor/0.1",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    throw new Error(`UN News RSS returned HTTP ${res.status}`);
  }

  const xml = await res.text();
  return parseUnNewsRssXml(xml, countryMatchers, new Date(), maxRecords);
}
