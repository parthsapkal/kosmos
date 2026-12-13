import { z } from "zod";
import type { EpistemicStatus, EventCategory } from "../../types/kosmos.ts";

export const BriefingQueryParamsSchema = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "country must be a 3-letter ISO3 code")
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type BriefingQueryParams = z.infer<typeof BriefingQueryParamsSchema>;

export const BriefingFactSchema = z.object({
  statement: z.string().min(1),
  sourceName: z.string().min(1),
  sourceUrl: z.string().min(1),
  date: z.string().min(1),
});

export const BriefingAnalysisSectionSchema = z.object({
  heading: z.string().min(1),
  body: z.string().min(1),
  perspective: z.enum([
    "historical_context",
    "actors_motivations",
    "consequences",
  ]),
});

export type BriefingFactDto = z.infer<typeof BriefingFactSchema>;
export type BriefingAnalysisSectionDto = z.infer<
  typeof BriefingAnalysisSectionSchema
>;

export interface BriefingCountryDto {
  iso3: string;
  name: string;
}

export interface BriefingSourceDto {
  sourceName: string;
  organization: string;
  licenseType: string | null;
  citationUrl: string;
  citationNote: string | null;
}

export interface BriefingLinkedEventDto {
  id: string;
  title: string;
  category: EventCategory;
  occurredAt: string;
  locationName: string;
  epistemicStatus: EpistemicStatus;
}

export interface BriefingRecordDto {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  status: "draft" | "published";
  verifiedFacts: BriefingFactDto[];
  analysisSections: BriefingAnalysisSectionDto[];
  readingTimeMinutes: number;
  publishedAt: string | null;
  updatedAt: string;
  isSimulated: boolean;
  countries: BriefingCountryDto[];
  sources: BriefingSourceDto[];
  linkedEvents: BriefingLinkedEventDto[];
}

export interface BriefingsQueryResult {
  briefings: BriefingRecordDto[];
  availableCountries: BriefingCountryDto[];
  supabaseConfigured: boolean;
}

export interface RawBriefingRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  status: "draft" | "published";
  verified_facts: unknown;
  analysis_sections: unknown;
  reading_time_minutes: number;
  published_at: string | null;
  updated_at: string;
  is_simulated: boolean;
  briefing_countries?: Array<{
    country_iso3: string;
    countries?: { iso3: string; name: string } | Array<{ iso3: string; name: string }> | null;
  }> | null;
  briefing_sources?: Array<{
    citation_url: string;
    citation_note: string | null;
    sources?:
      | { name: string; organization: string; license_type: string | null }
      | Array<{ name: string; organization: string; license_type: string | null }>
      | null;
  }> | null;
  briefing_events?: Array<{
    events?:
      | {
          id: string;
          title: string;
          category: EventCategory;
          occurred_at: string;
          location_name: string;
          epistemic_status: EpistemicStatus;
        }
      | Array<{
          id: string;
          title: string;
          category: EventCategory;
          occurred_at: string;
          location_name: string;
          epistemic_status: EpistemicStatus;
        }>
      | null;
  }> | null;
}

function unwrapSingle<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

export function mapRawBriefingRow(row: RawBriefingRow): BriefingRecordDto {
  const factsParsed = z.array(BriefingFactSchema).safeParse(row.verified_facts);
  const analysisParsed = z
    .array(BriefingAnalysisSectionSchema)
    .safeParse(row.analysis_sections);

  const countries: BriefingCountryDto[] = [];
  for (const link of row.briefing_countries ?? []) {
    const c = unwrapSingle(link.countries);
    countries.push({
      iso3: c?.iso3 ?? link.country_iso3,
      name: c?.name ?? link.country_iso3,
    });
  }
  countries.sort((a, b) => a.name.localeCompare(b.name));

  const sources: BriefingSourceDto[] = [];
  for (const srcLink of row.briefing_sources ?? []) {
    const meta = unwrapSingle(srcLink.sources);
    if (!meta) continue;
    sources.push({
      sourceName: meta.name,
      organization: meta.organization,
      licenseType: meta.license_type,
      citationUrl: srcLink.citation_url,
      citationNote: srcLink.citation_note,
    });
  }

  const linkedEvents: BriefingLinkedEventDto[] = [];
  for (const evLink of row.briefing_events ?? []) {
    const ev = unwrapSingle(evLink.events);
    if (!ev) continue;
    linkedEvents.push({
      id: ev.id,
      title: ev.title,
      category: ev.category,
      occurredAt: ev.occurred_at,
      locationName: ev.location_name,
      epistemicStatus: ev.epistemic_status,
    });
  }

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    status: row.status,
    verifiedFacts: factsParsed.success ? factsParsed.data : [],
    analysisSections: analysisParsed.success ? analysisParsed.data : [],
    readingTimeMinutes: row.reading_time_minutes,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    isSimulated: row.is_simulated,
    countries,
    sources,
    linkedEvents,
  };
}
