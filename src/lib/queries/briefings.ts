import { getSupabaseClient } from "@/lib/supabase/client";
import {
  BriefingQueryParamsSchema,
  mapRawBriefingRow,
  type BriefingCountryDto,
  type BriefingQueryParams,
  type BriefingRecordDto,
  type BriefingsQueryResult,
  type RawBriefingRow,
} from "./briefings-dto";

export * from "./briefings-dto";

const BRIEFING_SELECT = `
  id,
  slug,
  title,
  subtitle,
  status,
  verified_facts,
  analysis_sections,
  reading_time_minutes,
  published_at,
  updated_at,
  is_simulated,
  briefing_countries (
    country_iso3,
    countries ( iso3, name )
  ),
  briefing_sources (
    citation_url,
    citation_note,
    sources ( name, organization, license_type )
  ),
  briefing_events (
    events (
      id,
      title,
      category,
      occurred_at,
      location_name,
      epistemic_status
    )
  )
`;

export async function queryBriefings(
  rawParams: Partial<BriefingQueryParams> = {}
): Promise<BriefingsQueryResult> {
  const params = BriefingQueryParamsSchema.parse(rawParams);
  const supabase = getSupabaseClient();

  if (!supabase) {
    return {
      briefings: [],
      availableCountries: [],
      supabaseConfigured: false,
    };
  }

  const { data, error } = await supabase
    .from("briefings")
    .select(BRIEFING_SELECT)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(params.limit);

  if (error) {
    throw new Error(`Failed to load briefings: ${error.message}`);
  }

  const allMapped = ((data ?? []) as RawBriefingRow[]).map(mapRawBriefingRow);

  const countryMap = new Map<string, BriefingCountryDto>();
  for (const b of allMapped) {
    for (const c of b.countries) {
      countryMap.set(c.iso3, c);
    }
  }
  const availableCountries = Array.from(countryMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  const briefings = params.country
    ? allMapped.filter((b) =>
        b.countries.some((c) => c.iso3 === params.country)
      )
    : allMapped;

  return {
    briefings,
    availableCountries,
    supabaseConfigured: true,
  };
}

export async function queryBriefingBySlug(
  slug: string
): Promise<{ briefing: BriefingRecordDto | null; supabaseConfigured: boolean }> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { briefing: null, supabaseConfigured: false };
  }

  const { data, error } = await supabase
    .from("briefings")
    .select(BRIEFING_SELECT)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load briefing "${slug}": ${error.message}`);
  }

  return {
    briefing: data ? mapRawBriefingRow(data as RawBriefingRow) : null,
    supabaseConfigured: true,
  };
}
