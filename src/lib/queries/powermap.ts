import { getBlocById, MULTILATERAL_BLOCS } from "@/lib/data/powermap-blocs";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { EpistemicStatus } from "@/types/kosmos";
import type { CountryIndicatorDto, CountryNodeDto } from "./dependencies-dto";
import {
  POWERMAP_VALID_DOMAINS,
  PowerMapQueryParamsSchema,
  resolveCountryBlocs,
  summarizePowerMapDomains,
  type PowerMapDomain,
  type PowerMapQueryParams,
  type PowerMapQueryResult,
  type PowerMapRelationDto,
} from "./powermap-dto";

export * from "./powermap-dto";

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
  domain: PowerMapDomain;
  relationship_type: string;
  directionality: "directed" | "bidirectional";
  metric_value: number | string | null;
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

export async function queryPowerMap(
  rawParams: Partial<PowerMapQueryParams>
): Promise<PowerMapQueryResult> {
  const params = PowerMapQueryParamsSchema.parse(rawParams);
  const activeBloc =
    params.bloc === "all" ? null : (getBlocById(params.bloc) ?? null);
  const supabase = getSupabaseClient();

  if (!supabase) {
    return {
      focusCountry: null,
      availableCountries: [],
      activeBloc,
      focusBlocs: resolveCountryBlocs(params.country),
      allBlocs: MULTILATERAL_BLOCS,
      domainCounts: { alliance: 0, treaty: 0, diplomatic: 0, sanction: 0 },
      relations: [],
      structuralCapacity: [],
      supabaseConfigured: false,
    };
  }

  let relQuery = supabase
    .from("country_relationships")
    .select(
      `
      id,
      source_iso3,
      target_iso3,
      domain,
      relationship_type,
      directionality,
      metric_value,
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
    .in("domain", [...POWERMAP_VALID_DOMAINS])
    .limit(200);

  if (params.domain !== "all") {
    relQuery = relQuery.eq("domain", params.domain);
  }

  const [
    { data: countriesData, error: countriesErr },
    { data: relData, error: relErr },
    { data: indicatorsData, error: indicatorsErr },
  ] = await Promise.all([
    supabase
      .from("countries")
      .select("iso3, name, region, centroid_lat, centroid_lng")
      .order("name", { ascending: true }),
    relQuery,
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
  ]);

  if (countriesErr) {
    throw new Error(`Failed to load countries: ${countriesErr.message}`);
  }
  if (relErr) {
    throw new Error(`Failed to load PowerMap relationships: ${relErr.message}`);
  }
  if (indicatorsErr) {
    throw new Error(
      `Failed to load structural capacity indicators: ${indicatorsErr.message}`
    );
  }

  const countryByIso3 = new Map<string, CountryRow>();
  for (const row of (countriesData ?? []) as CountryRow[]) {
    countryByIso3.set(row.iso3, row);
  }

  const allPowerRelations = (relData ?? []) as RelationshipRow[];

  // Build available countries list from relationship participants + multilateral bloc members
  const countrySet = new Set<string>([params.country]);
  for (const rel of allPowerRelations) {
    countrySet.add(rel.source_iso3);
    countrySet.add(rel.target_iso3);
  }
  for (const bloc of MULTILATERAL_BLOCS) {
    for (const iso of bloc.memberIso3s) {
      if (countryByIso3.has(iso)) countrySet.add(iso);
    }
  }

  const availableCountries = Array.from(countrySet)
    .map((iso3) => ({
      iso3,
      name: countryByIso3.get(iso3)?.name ?? iso3,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Filter relations by activeBloc if selected, otherwise by focusCountry
  const blocSet = activeBloc ? new Set(activeBloc.memberIso3s) : null;
  const filteredRows = allPowerRelations.filter((row) => {
    if (blocSet) {
      return blocSet.has(row.source_iso3) && blocSet.has(row.target_iso3);
    }
    return row.source_iso3 === params.country || row.target_iso3 === params.country;
  });

  const relations: PowerMapRelationDto[] = filteredRows
    .slice(0, params.limit)
    .map((row) => {
      const srcCountry = countryByIso3.get(row.source_iso3);
      const tgtCountry = countryByIso3.get(row.target_iso3);
      const partnerIso3 =
        row.source_iso3 === params.country ? row.target_iso3 : row.source_iso3;
      const partner = countryByIso3.get(partnerIso3);
      const srcMeta = unwrapSingle(row.sources);
      const yearNum = toFiniteNumber(row.metric_value);

      return {
        id: row.id,
        sourceIso3: row.source_iso3,
        sourceName: srcCountry?.name ?? row.source_iso3,
        sourceLat: toFiniteNumber(srcCountry?.centroid_lat),
        sourceLng: toFiniteNumber(srcCountry?.centroid_lng),
        targetIso3: row.target_iso3,
        targetName: tgtCountry?.name ?? row.target_iso3,
        targetLat: toFiniteNumber(tgtCountry?.centroid_lat),
        targetLng: toFiniteNumber(tgtCountry?.centroid_lng),
        partnerIso3,
        partnerName: partner?.name ?? partnerIso3,
        partnerRegion: partner?.region ?? "Unknown",
        domain: row.domain,
        relationshipType: row.relationship_type,
        directionality: row.directionality,
        sinceYear: yearNum !== null ? Math.round(yearNum) : row.period_year,
        epistemicStatus: row.epistemic_status,
        isSimulated: row.is_simulated,
        sourceNameAttribution: srcMeta?.name ?? "Official Diplomatic Record",
        sourceOrganization:
          srcMeta?.organization ?? "Multilateral / Foreign Ministry Record",
        sourceLicense: srcMeta?.license_type ?? null,
        originalUrl: row.original_url,
      };
    });

  // Compute domain counts for the focus scope (all domains if filtered by country/bloc)
  const domainCounts = summarizePowerMapDomains(relations);

  const seenIndicators = new Set<string>();
  const structuralCapacity: CountryIndicatorDto[] = [];
  for (const row of (indicatorsData ?? []) as IndicatorRow[]) {
    if (seenIndicators.has(row.indicator_code)) continue;
    const numeric = toFiniteNumber(row.metric_value);
    if (numeric === null) continue;
    seenIndicators.add(row.indicator_code);
    const srcMeta = unwrapSingle(row.sources);

    structuralCapacity.push({
      indicatorCode: row.indicator_code,
      indicatorName: row.indicator_name,
      metricValue: numeric,
      metricUnit: row.metric_unit,
      periodYear: row.period_year,
      epistemicStatus: row.epistemic_status,
      isSimulated: row.is_simulated,
      sourceName: srcMeta?.name ?? "World Bank / OWID",
      sourceOrganization: srcMeta?.organization ?? "International Data Source",
      sourceLicense: srcMeta?.license_type ?? null,
      originalUrl: row.original_url,
    });
  }

  return {
    focusCountry: toCountryNode(countryByIso3.get(params.country)),
    availableCountries,
    activeBloc,
    focusBlocs: resolveCountryBlocs(params.country),
    allBlocs: MULTILATERAL_BLOCS,
    domainCounts,
    relations,
    structuralCapacity,
    supabaseConfigured: true,
  };
}
