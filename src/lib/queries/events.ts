import { getSupabaseClient } from "@/lib/supabase/client";
import {
  EventQueryParamsSchema,
  mapRawEventRow,
  type CountrySummaryDto,
  type EventQueryParams,
  type EventsQueryResult,
  type RawEventRow,
} from "./event-dto";

export * from "./event-dto";

export async function queryEvents(
  params: EventQueryParams
): Promise<EventsQueryResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      events: [],
      total: 0,
      limit: params.limit,
      offset: params.offset,
      hasMore: false,
      supabaseConfigured: false,
    };
  }

  let countryEventIds: string[] | null = null;
  if (params.country) {
    const { data: links, error: linkErr } = await supabase
      .from("event_countries")
      .select("event_id")
      .eq("country_iso3", params.country);

    if (linkErr) {
      throw new Error(`Failed to filter events by country: ${linkErr.message}`);
    }

    countryEventIds = (links ?? []).map((row) => row.event_id as string);
    if (countryEventIds.length === 0) {
      return {
        events: [],
        total: 0,
        limit: params.limit,
        offset: params.offset,
        hasMore: false,
        supabaseConfigured: true,
      };
    }
  }

  let query = supabase
    .from("events")
    .select(
      `
        id,
        title,
        summary,
        category,
        severity_level,
        occurred_at,
        published_at,
        lat,
        lng,
        location_name,
        location_precision,
        epistemic_status,
        is_simulated,
        event_countries (
          role,
          countries ( iso3, name )
        ),
        event_sources (
          id,
          original_url,
          original_title,
          publisher_domain,
          language,
          source_published_at,
          fetched_at,
          sources ( name, organization, reliability_tier )
        )
      `,
      { count: "exact" }
    )
    .range(params.offset, params.offset + params.limit - 1);

  if (params.sort === "importance") {
    query = query
      .order("severity_level", { ascending: false, nullsFirst: false })
      .order("occurred_at", { ascending: false });
  } else {
    query = query.order("occurred_at", { ascending: false });
  }

  if (params.priority === "high") {
    query = query.gte("severity_level", 70);
  } else if (params.priority === "elevated") {
    query = query.gte("severity_level", 45);
  }

  if (!params.includeSimulated) {
    query = query.eq("is_simulated", false);
  }
  if (params.category) {
    query = query.eq("category", params.category);
  }
  if (params.epistemicStatus) {
    query = query.eq("epistemic_status", params.epistemicStatus);
  }
  if (countryEventIds) {
    query = query.in("id", countryEventIds);
  }
  if (params.hasCoordinates) {
    query = query.not("lat", "is", null).not("lng", "is", null);
  }
  if (params.days) {
    const cutoff = new Date(
      Date.now() - params.days * 24 * 60 * 60 * 1000
    ).toISOString();
    query = query.gte("occurred_at", cutoff);
  }
  if (params.q) {
    const safePattern = `%${params.q.replace(/[%_,()]/g, " ").trim()}%`;
    query = query.or(`title.ilike.${safePattern},summary.ilike.${safePattern}`);
  }

  const { data, error, count } = await query;
  if (error) {
    throw new Error(`Failed to fetch events from Supabase: ${error.message}`);
  }

  const mapped = ((data ?? []) as unknown as RawEventRow[]).map(mapRawEventRow);
  const total = count ?? mapped.length;

  return {
    events: mapped,
    total,
    limit: params.limit,
    offset: params.offset,
    hasMore: params.offset + mapped.length < total,
    supabaseConfigured: true,
  };
}

export { EventQueryParamsSchema };

export async function queryCountriesWithCounts(): Promise<{
  countries: CountrySummaryDto[];
  supabaseConfigured: boolean;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { countries: [], supabaseConfigured: false };
  }

  const [countriesRes, linksRes] = await Promise.all([
    supabase
      .from("countries")
      .select(
        "iso3, iso2, name, official_name, region, subregion, centroid_lat, centroid_lng"
      )
      .order("name", { ascending: true }),
    supabase.from("event_countries").select("country_iso3"),
  ]);

  if (countriesRes.error) {
    throw new Error(
      `Failed to fetch countries from Supabase: ${countriesRes.error.message}`
    );
  }

  const counts = new Map<string, number>();
  if (!linksRes.error && linksRes.data) {
    for (const row of linksRes.data) {
      const iso = String(row.country_iso3).trim();
      counts.set(iso, (counts.get(iso) ?? 0) + 1);
    }
  }

  const countries: CountrySummaryDto[] = (countriesRes.data ?? []).map((c) => {
    const iso3 = String(c.iso3).trim();
    return {
      iso3,
      iso2: String(c.iso2).trim(),
      name: c.name as string,
      officialName: c.official_name as string,
      region: c.region as string,
      subregion: (c.subregion as string | null) ?? null,
      centroidLat: Number(c.centroid_lat),
      centroidLng: Number(c.centroid_lng),
      eventCount: counts.get(iso3) ?? 0,
    };
  });

  return { countries, supabaseConfigured: true };
}
