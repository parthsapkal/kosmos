import { z } from "zod";
import {
  computeEventImportanceScore,
  getImportanceTier,
  type ImportanceTier,
} from "../data/event-importance.ts";
import type { EpistemicStatus, EventCategory } from "../../types/kosmos.ts";

export const EventQueryParamsSchema = z.object({
  category: z
    .enum([
      "conflict",
      "diplomacy",
      "election",
      "economy_trade",
      "energy_resource",
      "security",
      "governance",
      "disaster",
      "humanitarian",
    ])
    .optional(),
  epistemicStatus: z
    .enum([
      "verified_fact",
      "corroborated_report",
      "unverified_report",
      "analysis",
    ])
    .optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  q: z.string().trim().max(120).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
  hasCoordinates: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  includeSimulated: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(500).default(30),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(["recent", "importance"]).default("recent"),
  priority: z.enum(["high", "elevated"]).optional(),
});

export type EventQueryParams = z.infer<typeof EventQueryParamsSchema>;

export interface EventSourceDto {
  id: string;
  sourceName: string;
  organization: string;
  reliabilityTier: string;
  originalUrl: string;
  originalTitle: string | null;
  publisherDomain: string | null;
  language: string | null;
  sourcePublishedAt: string;
  fetchedAt: string;
}

export interface EventCountryDto {
  iso3: string;
  name: string;
  role: string;
}

export interface EventRecordDto {
  id: string;
  title: string;
  summary: string;
  category: EventCategory;
  severityLevel: number | null;
  importanceScore: number;
  importanceTier: ImportanceTier;
  occurredAt: string;
  publishedAt: string;
  lat: number | null;
  lng: number | null;
  locationName: string | null;
  locationPrecision: string | null;
  epistemicStatus: EpistemicStatus;
  isSimulated: boolean;
  countries: EventCountryDto[];
  sources: EventSourceDto[];
}

export interface EventsQueryResult {
  events: EventRecordDto[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  supabaseConfigured: boolean;
}

export interface CountrySummaryDto {
  iso3: string;
  iso2: string;
  name: string;
  officialName: string;
  region: string;
  subregion: string | null;
  centroidLat: number;
  centroidLng: number;
  eventCount: number;
}

export interface RawEventRow {
  id: string;
  title: string;
  summary: string;
  category: EventCategory;
  severity_level: number | null;
  occurred_at: string;
  published_at: string;
  lat: number | null;
  lng: number | null;
  location_name: string | null;
  location_precision: string | null;
  epistemic_status: EpistemicStatus;
  is_simulated: boolean;
  event_countries?: Array<{
    role: string;
    countries:
      | { iso3: string; name: string }
      | Array<{ iso3: string; name: string }>
      | null;
  }>;
  event_sources?: Array<{
    id: string;
    original_url: string;
    original_title: string | null;
    publisher_domain: string | null;
    language: string | null;
    source_published_at: string;
    fetched_at: string;
    sources:
      | { name: string; organization: string; reliability_tier: string }
      | Array<{ name: string; organization: string; reliability_tier: string }>
      | null;
  }>;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function mapRawEventRow(row: RawEventRow): EventRecordDto {
  const countries: EventCountryDto[] = (row.event_countries ?? [])
    .map((link) => {
      const country = unwrapSingle(link.countries);
      if (!country) return null;
      return {
        iso3: country.iso3,
        name: country.name,
        role: link.role,
      };
    })
    .filter((c): c is EventCountryDto => c !== null);

  const sources: EventSourceDto[] = (row.event_sources ?? []).map((srcLink) => {
    const src = unwrapSingle(srcLink.sources);
    return {
      id: srcLink.id,
      sourceName: src?.name ?? "External Source",
      organization: src?.organization ?? "Unknown",
      reliabilityTier: src?.reliability_tier ?? "news_aggregator",
      originalUrl: srcLink.original_url,
      originalTitle: srcLink.original_title,
      publisherDomain: srcLink.publisher_domain,
      language: srcLink.language,
      sourcePublishedAt: srcLink.source_published_at,
      fetchedAt: srcLink.fetched_at,
    };
  });

  const importanceScore =
    typeof row.severity_level === "number" &&
    Number.isFinite(row.severity_level) &&
    row.severity_level >= 10
      ? Math.min(99, Math.round(row.severity_level))
      : computeEventImportanceScore({
          category: row.category,
          epistemicStatus: row.epistemic_status,
          title: row.title,
          summary: row.summary,
          countryCount: countries.length,
          locationPrecision: row.location_precision,
        });

  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    category: row.category,
    severityLevel: row.severity_level,
    importanceScore,
    importanceTier: getImportanceTier(importanceScore),
    occurredAt: row.occurred_at,
    publishedAt: row.published_at,
    lat: row.lat,
    lng: row.lng,
    locationName: row.location_name,
    locationPrecision: row.location_precision,
    epistemicStatus: row.epistemic_status,
    isSimulated: row.is_simulated,
    countries,
    sources,
  };
}
