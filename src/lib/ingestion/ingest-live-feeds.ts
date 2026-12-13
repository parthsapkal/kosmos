import { fetchNormalizedGdeltV2Events } from "./gdelt-v2-events.ts";
import { SupabaseIngestionRepository } from "./repository.ts";
import {
  GDELT_V2_EVENTS_SOURCE_RECORD,
  loadCountryReferenceData,
  UN_NEWS_SOURCE_RECORD,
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
  repository?: IngestionRepository;
  logger?: Pick<Console, "info" | "error">;
}): Promise<LiveFeedSummary> {
  const logger = options?.logger ?? console;
  const repo = options?.repository ?? new SupabaseIngestionRepository();
  const ref = loadCountryReferenceData();
  const validIso3Set = new Set(ref.seeds.map((c) => c.iso3));

  const countriesSeeded = await repo.seedCountries(ref.seeds);

  const [gdeltItems, unNewsItems] = await Promise.all([
    fetchNormalizedGdeltV2Events({
      maxRecords: options?.gdeltLimit ?? 25,
      validIso3Set,
    }),
    fetchNormalizedUnNewsItems(ref.matchers, options?.unNewsLimit ?? 15),
  ]);

  const gdeltSummary = await persistFeedBatch(
    repo,
    GDELT_V2_EVENTS_SOURCE_RECORD,
    gdeltItems,
    logger
  );
  const unNewsSummary = await persistFeedBatch(
    repo,
    UN_NEWS_SOURCE_RECORD,
    unNewsItems,
    logger
  );

  return {
    countriesSeeded,
    feeds: [gdeltSummary, unNewsSummary],
  };
}
