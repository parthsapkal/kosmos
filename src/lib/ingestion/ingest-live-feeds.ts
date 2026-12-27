import { fetchNormalizedGdeltV2Events } from "./gdelt-v2-events.ts";
import {
  fetchNormalizedGdacsAlerts,
  fetchNormalizedNasaEonetEvents,
  fetchNormalizedUsgsEarthquakes,
} from "./physical-crisis-feeds.ts";
import { SupabaseIngestionRepository } from "./repository.ts";
import {
  GDACS_ALERT_SOURCE_RECORD,
  GDELT_V2_EVENTS_SOURCE_RECORD,
  loadCountryReferenceData,
  NASA_EONET_SOURCE_RECORD,
  UN_NEWS_SOURCE_RECORD,
  USGS_EARTHQUAKE_SOURCE_RECORD,
} from "./seed-reference.ts";
import type {
  IngestionRepository,
  NormalizedGdeltArticle,
  SourceSeedRecord,
} from "./types.ts";
import { fetchNormalizedUnNewsItems } from "./un-news.ts";

export interface LiveFeedSummary {
  countriesSeeded: number;
  feeds: Array<{
    sourceName: string;
    sourceId: string;
    fetched: number;
    inserted: number;
    duplicates: number;
    failed: number;
    errors: string[];
  }>;
}

async function persistFeedBatch(
  repo: IngestionRepository,
  sourceRecord: SourceSeedRecord,
  items: NormalizedGdeltArticle[],
  logger: Pick<Console, "info" | "error">
) {
  const sourceId = repo.ensureSource
    ? await repo.ensureSource(sourceRecord)
    : await repo.ensureGdeltSource();

  let inserted = 0;
  let duplicates = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const item of items) {
    try {
      const outcome = await repo.ingestArticle(sourceId, item);
      if (outcome === "inserted") inserted++;
      else duplicates++;
    } catch (err) {
      failed++;
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${item.externalItemId}: ${msg}`);
      logger.error(`[kosmos:ingest] ${sourceRecord.name} error: ${msg}`);
    }
  }

  logger.info(
    `[kosmos:ingest] ${sourceRecord.name}: fetched=${items.length}, inserted=${inserted}, duplicates=${duplicates}, failed=${failed}`
  );

  return {
    sourceName: sourceRecord.name,
    sourceId,
    fetched: items.length,
    inserted,
    duplicates,
    failed,
    errors,
  };
}

export async function runLiveFeedsIngestion(options?: {
  gdeltLimit?: number;
  unNewsLimit?: number;
  usgsLimit?: number;
  eonetLimit?: number;
  gdacsLimit?: number;
  repository?: IngestionRepository;
  logger?: Pick<Console, "info" | "error">;
}): Promise<LiveFeedSummary> {
  const logger = options?.logger ?? console;
  const repo = options?.repository ?? new SupabaseIngestionRepository();
  const ref = loadCountryReferenceData();
  const validIso3Set = new Set(ref.seeds.map((c) => c.iso3));
  const countryByIso3 = new Map(ref.seeds.map((c) => [c.iso3, c]));

  const countriesSeeded = await repo.seedCountries(ref.seeds);

  const [gdeltRes, unRes, usgsRes, eonetRes, gdacsRes] = await Promise.allSettled([
    fetchNormalizedGdeltV2Events({
      maxRecords: options?.gdeltLimit ?? 40,
      validIso3Set,
      countryByIso3,
      matchers: ref.matchers,
    }),
    fetchNormalizedUnNewsItems(ref.matchers, options?.unNewsLimit ?? 25),
    fetchNormalizedUsgsEarthquakes(ref.matchers, options?.usgsLimit ?? 40),
    fetchNormalizedNasaEonetEvents(ref.matchers, options?.eonetLimit ?? 20),
    fetchNormalizedGdacsAlerts(ref.matchers, options?.gdacsLimit ?? 35),
  ]);

  const batches: Array<{
    source: SourceSeedRecord;
    result: PromiseSettledResult<NormalizedGdeltArticle[]>;
  }> = [
    { source: GDELT_V2_EVENTS_SOURCE_RECORD, result: gdeltRes },
    { source: UN_NEWS_SOURCE_RECORD, result: unRes },
    { source: USGS_EARTHQUAKE_SOURCE_RECORD, result: usgsRes },
    { source: NASA_EONET_SOURCE_RECORD, result: eonetRes },
    { source: GDACS_ALERT_SOURCE_RECORD, result: gdacsRes },
  ];

  const feeds: LiveFeedSummary["feeds"] = [];
  for (const batch of batches) {
    if (batch.result.status === "fulfilled") {
      feeds.push(
        await persistFeedBatch(repo, batch.source, batch.result.value, logger)
      );
    } else {
      const msg =
        batch.result.reason instanceof Error
          ? batch.result.reason.message
          : String(batch.result.reason);
      logger.error(`[kosmos:ingest] ${batch.source.name} fetch failed: ${msg}`);
    }
  }

  return {
    countriesSeeded,
    feeds,
  };
}
