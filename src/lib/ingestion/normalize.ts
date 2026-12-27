import { createHash } from "node:crypto";
import type { EventCategory } from "../../types/kosmos.ts";
import type { CountryMatcherEntry } from "./seed-reference.ts";
import {
  GdeltDocArticleRawSchema,
  NormalizedGdeltArticleSchema,
  type NormalizedGdeltArticle,
} from "./types.ts";

const TRACKING_PARAM_PREFIXES = ["utm_", "fbclid", "gclid", "mc_cid", "mc_eid"];

/**
 * Strips common tracking query params and normalizes trailing slashes
 * so minor URL variants resolve to the same deterministic external ID.
 */
export function canonicalizeArticleUrl(rawUrl: string): string {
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

/**
 * Parses GDELT's `YYYYMMDDTHHMMSSZ` (or ISO-8601) timestamp into a UTC Date.
 */
export function parseGdeltSeenDate(raw: string): Date | null {
  const trimmed = raw.trim();
  const compactMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/i.exec(
    trimmed
  );

  if (compactMatch) {
    const [, y, m, d, hh, mm, ss] = compactMatch;
    const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}Z`;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    // Reject calendar overflows like Feb 30
    if (
      date.getUTCFullYear() !== Number(y) ||
      date.getUTCMonth() + 1 !== Number(m) ||
      date.getUTCDate() !== Number(d)
    ) {
      return null;
    }
    return date;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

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

export function truncateAtBoundary(text: string, maxLen = 280): string {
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

export function classifyGdeltTitleCategory(title: string): EventCategory {
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(title)) {
      return rule.category;
    }
  }
  return "governance";
}

/**
 * Conservatively identifies ISO3 country codes explicitly referenced in the title.
 * Never infers event countries from the publisher's `sourcecountry`.
 */
export function identifyCountriesInTitle(
  title: string,
  matchers: CountryMatcherEntry[]
): string[] {
  const matched = new Set<string>();
  for (const entry of matchers) {
    if (entry.patterns.some((pattern) => pattern.test(title))) {
      matched.add(entry.iso3);
    }
  }
  return Array.from(matched);
}

export type NormalizeOutcome =
  | { ok: true; data: NormalizedGdeltArticle }
  | { ok: false; reason: string };

export function normalizeGdeltArticle(
  rawItem: unknown,
  retrievedAt: Date,
  countryMatchers: CountryMatcherEntry[]
): NormalizeOutcome {
  const rawParsed = GdeltDocArticleRawSchema.safeParse(rawItem);
  if (!rawParsed.success) {
    return {
      ok: false,
      reason: `Missing or invalid GDELT fields: ${rawParsed.error.issues[0]?.message ?? "invalid record"}`,
    };
  }

  const raw = rawParsed.data;

  let canonicalUrl: string;
  try {
    canonicalUrl = canonicalizeArticleUrl(raw.url);
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Invalid article URL",
    };
  }

  const publishedAt = parseGdeltSeenDate(raw.seendate);
  if (!publishedAt) {
    return {
      ok: false,
      reason: `Unparseable seendate timestamp: "${raw.seendate}"`,
    };
  }

  const cleanDomain = raw.domain.trim().toLowerCase();
  const cleanTitle = raw.title.replace(/\s+/g, " ").trim();
  if (!cleanTitle) {
    return { ok: false, reason: "Article title is empty after trimming" };
  }

  const urlHash = createHash("sha256").update(canonicalUrl).digest("hex");
  const externalKey = `gdelt-doc:${urlHash.slice(0, 32)}`;

  const summary = `Unverified media report indexed by GDELT DOC 2.0 from ${cleanDomain} (${publishedAt.toISOString()}). Refer to the original publisher link for full context.`;

  const candidate: NormalizedGdeltArticle = {
    externalId: externalKey,
    externalItemId: externalKey,
    title: cleanTitle.slice(0, 500),
    summary,
    originalUrl: canonicalUrl,
    publisherDomain: cleanDomain,
    language: raw.language?.trim() || null,
    publisherCountry: raw.sourcecountry?.trim() || null,
    occurredAt: publishedAt,
    publishedAt,
    fetchedAt: retrievedAt,
    category: classifyGdeltTitleCategory(cleanTitle),
    epistemicStatus: "unverified_report",
    isSimulated: false,
    countryIso3s: identifyCountriesInTitle(cleanTitle, countryMatchers),
  };

  const validated = NormalizedGdeltArticleSchema.safeParse(candidate);
  if (!validated.success) {
    return {
      ok: false,
      reason: `Normalized validation failed: ${validated.error.message}`,
    };
  }

  return { ok: true, data: validated.data };
}
