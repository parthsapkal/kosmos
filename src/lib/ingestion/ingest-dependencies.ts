import { getSupabaseAdminClient } from "../supabase/admin.ts";
import { SupabaseIngestionRepository } from "./repository.ts";
import { fetchOwidPrimaryEnergy } from "./owid-energy.ts";
import {
  loadCountryReferenceData,
  OWID_ENERGY_SOURCE_RECORD,
  UN_COMTRADE_SOURCE_RECORD,
  WORLD_BANK_SOURCE_RECORD,
} from "./seed-reference.ts";
import {
  fetchComtradeBilateralFlows,
  type NormalizedTradeRelationship,
} from "./un-comtrade.ts";
import {
  fetchWorldBankIndicators,
  type NormalizedIndicatorRecord,
} from "./world-bank.ts";

export interface DependenciesIngestSummary {
  countriesSeeded: number;
  relationshipsUpserted: number;
  worldBankIndicatorsUpserted: number;
  owidIndicatorsUpserted: number;
}

export async function runDependenciesIngestion(options?: {
  periodYear?: number;
  reporterIso3s?: string[];
  topPartners?: number;
}): Promise<DependenciesIngestSummary> {
  const supabase = getSupabaseAdminClient();
  const repo = new SupabaseIngestionRepository(supabase);
  const ref = loadCountryReferenceData();
  const validIso3Set = new Set(ref.seeds.map((c) => c.iso3));

  const countriesSeeded = await repo.seedCountries(ref.seeds);

  const [comtradeSourceId, wbSourceId, owidSourceId] = await Promise.all([
    repo.ensureSource(UN_COMTRADE_SOURCE_RECORD),
    repo.ensureSource(WORLD_BANK_SOURCE_RECORD),
    repo.ensureSource(OWID_ENERGY_SOURCE_RECORD),
  ]);

  const [flows, wbIndicators, owidIndicators] = await Promise.all([
    fetchComtradeBilateralFlows({
      periodYear: options?.periodYear ?? 2023,
      reporterIso3s: options?.reporterIso3s,
      topPartners: options?.topPartners ?? 10,
      validIso3Set,
    }),
    fetchWorldBankIndicators(validIso3Set),
    fetchOwidPrimaryEnergy(validIso3Set),
  ]);

  const relCount = await upsertRelationships(supabase, comtradeSourceId, flows);
  const wbCount = await upsertIndicators(supabase, wbSourceId, wbIndicators);
  const owidCount = await upsertIndicators(
    supabase,
    owidSourceId,
    owidIndicators
  );

  return {
    countriesSeeded,
    relationshipsUpserted: relCount,
    worldBankIndicatorsUpserted: wbCount,
    owidIndicatorsUpserted: owidCount,
  };
}

async function upsertRelationships(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  sourceId: string,
  flows: NormalizedTradeRelationship[]
): Promise<number> {
  if (flows.length === 0) return 0;

  const batchSize = 100;
  let total = 0;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < flows.length; i += batchSize) {
    const chunk = flows.slice(i, i + batchSize).map((f) => ({
      source_iso3: f.sourceIso3,
      target_iso3: f.targetIso3,
      domain: f.domain,
      relationship_type: f.relationshipType,
      directionality: f.directionality,
      metric_value: f.metricValue,
      metric_unit: f.metricUnit,
      period_year: f.periodYear,
      epistemic_status: f.epistemicStatus,
      is_simulated: f.isSimulated,
      source_id: sourceId,
      original_url: f.originalUrl,
      retrieved_at: nowIso,
    }));

    const { error } = await supabase
      .from("country_relationships")
      .upsert(chunk, {
        onConflict:
          "source_iso3,target_iso3,domain,relationship_type,period_year",
      });

    if (error) {
      throw new Error(`Failed to upsert country_relationships: ${error.message}`);
    }
    total += chunk.length;
  }

  return total;
}

async function upsertIndicators(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  sourceId: string,
  rows: NormalizedIndicatorRecord[]
): Promise<number> {
  if (rows.length === 0) return 0;

  const batchSize = 150;
  let total = 0;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize).map((r) => ({
      country_iso3: r.countryIso3,
      indicator_code: r.indicatorCode,
      indicator_name: r.indicatorName,
      metric_value: r.metricValue,
      metric_unit: r.metricUnit,
      period_year: r.periodYear,
      epistemic_status: "verified_fact" as const,
      is_simulated: false,
      source_id: sourceId,
      original_url: r.originalUrl,
      retrieved_at: nowIso,
    }));

    const { error } = await supabase
      .from("country_indicators")
      .upsert(chunk, {
        onConflict: "country_iso3,indicator_code,period_year",
      });

    if (error) {
      throw new Error(`Failed to upsert country_indicators: ${error.message}`);
    }
    total += chunk.length;
  }

  return total;
}
