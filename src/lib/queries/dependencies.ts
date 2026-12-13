import { getSupabaseClient } from "@/lib/supabase/client";
import type { EpistemicStatus, RelationshipDomain } from "@/types/kosmos";
import {
  computeFlowShares,
  DependencyQueryParamsSchema,
  resolveCommodityMetadata,
  type CountryIndicatorDto,
  type CountryNodeDto,
  type DependenciesQueryResult,
  type DependencyFlowDto,
  type DependencyQueryParams,
} from "./dependencies-dto";

export * from "./dependencies-dto";

interface CountryRow {
  iso3: string;
  name: string;
  region: string | null;
  centroid_lat: number | string | null;
  centroid_lng: number | string | null;
}

interface SourceMetaRow {
  name: string;
  organization: string;
  license_type: string | null;
}

interface RelationshipRow {
  id: string;
  source_iso3: string;
  target_iso3: string;
  domain: RelationshipDomain;
  relationship_type: string;
  metric_value: number | string | null;
  metric_unit: string | null;
  period_year: number | null;
  epistemic_status: EpistemicStatus;
  is_simulated: boolean;
  original_url: string | null;
  sources: SourceMetaRow | SourceMetaRow[] | null;
}

interface IndicatorRow {
  indicator_code: string;
  indicator_name: string;
  metric_value: number | string;
  metric_unit: string;
  period_year: number;
  epistemic_status: EpistemicStatus;
  is_simulated: boolean;
  original_url: string | null;
  sources: SourceMetaRow | SourceMetaRow[] | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function toFiniteNumber(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = typeof val === "number" ? val : Number(val);
  return Number.isFinite(num) ? num : null;
}

function toCountryNode(row: CountryRow | undefined): CountryNodeDto | null {
  if (!row) return null;
  return {
    iso3: row.iso3,
    name: row.name,
    region: row.region ?? "Unknown",
    lat: toFiniteNumber(row.centroid_lat),
    lng: toFiniteNumber(row.centroid_lng),
  };
}

export async function queryDependencies(
  rawParams: Partial<DependencyQueryParams>
): Promise<DependenciesQueryResult> {
  const params = DependencyQueryParamsSchema.parse(rawParams);
  const commodity = resolveCommodityMetadata(params.hsCode);
  const supabase = getSupabaseClient();

  if (!supabase) {
    return {
      focusCountry: null,
      availableCountries: [],
      commodity,
      direction: params.direction,
      flows: [],
      concentration: {
        trackedTotalValue: 0,
        partnerCount: 0,
        top1PartnerName: null,
        top1SharePct: 0,
        top3SharePct: 0,
      },
      indicators: [],
      supabaseConfigured: false,
    };
  }

  let flowQuery = supabase
    .from("country_relationships")
    .select(
      `
      id,
      source_iso3,
      target_iso3,
      domain,
      relationship_type,
      metric_value,
      metric_unit,
      period_year,
      epistemic_status,
      is_simulated,
      original_url,
      sources (
        name,
        organization,
        license_type
      )
    `
    )
    .order("metric_value", { ascending: false, nullsFirst: false })
    .limit(params.limit);

  if (params.direction === "imports") {
    flowQuery = flowQuery.eq("target_iso3", params.country);
  } else {
    flowQuery = flowQuery.eq("source_iso3", params.country);
  }

  if (commodity.relationshipType) {
    flowQuery = flowQuery.eq("relationship_type", commodity.relationshipType);
  }

  const [
    { data: countriesData, error: countriesErr },
    { data: flowsData, error: flowsErr },
    { data: indicatorsData, error: indicatorsErr },
    { data: reporterIsoData, error: reporterErr },
  ] = await Promise.all([
    supabase
      .from("countries")
      .select("iso3, name, region, centroid_lat, centroid_lng")
      .order("name", { ascending: true }),
    flowQuery,
    supabase
      .from("country_indicators")
      .select(
        `
        indicator_code,
        indicator_name,
        metric_value,
        metric_unit,
        period_year,
        epistemic_status,
        is_simulated,
        original_url,
        sources (
          name,
          organization,
          license_type
        )
      `
      )
      .eq("country_iso3", params.country)
      .order("period_year", { ascending: false }),
    supabase
      .from("country_relationships")
      .select("target_iso3, source_iso3")
      .limit(500),
  ]);

  if (countriesErr) {
    throw new Error(`Failed to load countries: ${countriesErr.message}`);
  }
  if (flowsErr) {
    throw new Error(`Failed to load bilateral trade flows: ${flowsErr.message}`);
  }
  if (indicatorsErr) {
    throw new Error(
      `Failed to load country dependency indicators: ${indicatorsErr.message}`
    );
  }
  if (reporterErr) {
    throw new Error(`Failed to list tracked reporters: ${reporterErr.message}`);
  }

  const countryByIso3 = new Map<string, CountryRow>();
  for (const row of (countriesData ?? []) as CountryRow[]) {
    countryByIso3.set(row.iso3, row);
  }

  const trackedIso3Set = new Set<string>();
  for (const row of (reporterIsoData ?? []) as Array<{
    target_iso3: string;
    source_iso3: string;
  }>) {
    if (params.direction === "imports") {
      trackedIso3Set.add(row.target_iso3);
    } else {
      trackedIso3Set.add(row.source_iso3);
    }
  }
  trackedIso3Set.add(params.country);

  const availableCountries = Array.from(trackedIso3Set)
    .map((iso3) => ({
      iso3,
      name: countryByIso3.get(iso3)?.name ?? iso3,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const rawFlows = ((flowsData ?? []) as RelationshipRow[]).map((row) => {
    const partnerIso3 =
      params.direction === "imports" ? row.source_iso3 : row.target_iso3;
    const partner = countryByIso3.get(partnerIso3);
    const src = unwrapSingle(row.sources);
    const value = toFiniteNumber(row.metric_value) ?? 0;

    return {
      id: row.id,
      sourceIso3: row.source_iso3,
      targetIso3: row.target_iso3,
      partnerIso3,
      partnerName: partner?.name ?? partnerIso3,
      partnerRegion: partner?.region ?? "Unknown",
      partnerLat: toFiniteNumber(partner?.centroid_lat),
      partnerLng: toFiniteNumber(partner?.centroid_lng),
      domain: row.domain,
      relationshipType: row.relationship_type,
      metricValue: value,
      metricUnit: row.metric_unit ?? "USD",
      periodYear: row.period_year,
      epistemicStatus: row.epistemic_status,
      isSimulated: row.is_simulated,
      sourceName: src?.name ?? "UN Comtrade",
      sourceOrganization: src?.organization ?? "United Nations Statistics Division",
      sourceLicense: src?.license_type ?? null,
      originalUrl: row.original_url,
    };
  });

  const { items: flowsWithShares, concentration } = computeFlowShares(rawFlows);

  // Deduplicate indicators keeping the latest period_year per indicator_code
  const seenIndicatorCodes = new Set<string>();
  const indicators: CountryIndicatorDto[] = [];
  for (const row of (indicatorsData ?? []) as IndicatorRow[]) {
    if (seenIndicatorCodes.has(row.indicator_code)) continue;
    const numeric = toFiniteNumber(row.metric_value);
    if (numeric === null) continue;
    seenIndicatorCodes.add(row.indicator_code);
    const src = unwrapSingle(row.sources);

    indicators.push({
      indicatorCode: row.indicator_code,
      indicatorName: row.indicator_name,
      metricValue: numeric,
      metricUnit: row.metric_unit,
      periodYear: row.period_year,
      epistemicStatus: row.epistemic_status,
      isSimulated: row.is_simulated,
      sourceName: src?.name ?? "World Bank / OWID",
      sourceOrganization: src?.organization ?? "International Statistical Source",
      sourceLicense: src?.license_type ?? null,
      originalUrl: row.original_url,
    });
  }

  return {
    focusCountry: toCountryNode(countryByIso3.get(params.country)),
    availableCountries,
    commodity,
    direction: params.direction,
    flows: flowsWithShares as DependencyFlowDto[],
    concentration,
    indicators,
    supabaseConfigured: true,
  };
}
