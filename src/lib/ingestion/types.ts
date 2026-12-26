import { z } from "zod";
import type { EpistemicStatus, EventCategory } from "../../types/kosmos.ts";

export const GdeltDocArticleRawSchema = z.object({
  url: z.string().trim().min(1),
  url_mobile: z.string().optional(),
  title: z.string().trim().min(1),
  seendate: z.string().trim().min(8),
  socialimage: z.string().optional(),
  domain: z.string().trim().min(1),
  language: z.string().trim().optional(),
  sourcecountry: z.string().trim().optional(),
});

export type GdeltDocArticleRaw = z.infer<typeof GdeltDocArticleRawSchema>;

export const GdeltDocResponseSchema = z.object({
  articles: z.array(z.unknown()).default([]),
});

export const NormalizedGdeltArticleSchema = z.object({
  externalId: z.string().min(1),
  externalItemId: z.string().min(1),
  title: z.string().min(1).max(500),
  summary: z.string().min(1),
  originalUrl: z.string().url(),
  publisherDomain: z.string().min(1),
  language: z.string().nullable(),
  publisherCountry: z.string().nullable(),
  occurredAt: z.date(),
  publishedAt: z.date(),
  fetchedAt: z.date(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  locationName: z.string().nullable().optional(),
  locationPrecision: z
    .enum(["exact", "city", "region", "country"])
    .nullable()
    .optional(),
  category: z.enum([
    "conflict",
    "diplomacy",
    "election",
    "economy_trade",
    "energy_resource",
    "security",
    "governance",
    "disaster",
    "humanitarian",
  ] satisfies [EventCategory, ...EventCategory[]]),
  epistemicStatus: z.enum([
    "verified_fact",
    "corroborated_report",
    "unverified_report",
    "analysis",
  ] satisfies [EpistemicStatus, ...EpistemicStatus[]]),
  isSimulated: z.literal(false),
  countryIso3s: z.array(z.string().length(3)),
});

export type NormalizedGdeltArticle = z.infer<
  typeof NormalizedGdeltArticleSchema
>;

export interface SourceSeedRecord {
  name: string;
  organization: string;
  base_url: string;
  license_type: string;
  attribution_text: string;
  reliability_tier:
    | "primary_official"
    | "multilateral"
    | "academic_ngo"
    | "news_aggregator";
}

export interface CountrySeedRecord {
  iso3: string;
  iso2: string;
  name: string;
  officialName: string;
  region: string;
  subregion: string | null;
  centroidLat: number;
  centroidLng: number;
}

export interface IngestionBatchResult {
  sourceId: string;
  countriesSeeded: number;
  fetched: number;
  normalized: number;
  inserted: number;
  duplicates: number;
  rejected: number;
  failed: number;
  errors: Array<{ item: string; message: string }>;
}

export interface IngestionRepository {
  ensureGdeltSource(): Promise<string>;
  ensureSource?(source: SourceSeedRecord): Promise<string>;
  seedCountries(countries: CountrySeedRecord[]): Promise<number>;
  ingestArticle(
    sourceId: string,
    article: NormalizedGdeltArticle
  ): Promise<"inserted" | "duplicate">;
}
