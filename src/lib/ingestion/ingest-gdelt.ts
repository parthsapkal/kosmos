import { fetchGdeltDocArticles, type FetchGdeltOptions } from "./gdelt.ts";
import { normalizeGdeltArticle } from "./normalize.ts";
import { SupabaseIngestionRepository } from "./repository.ts";
import {
  loadCountryReferenceData,
  type CountryMatcherEntry,
} from "./seed-reference.ts";
import type {
  CountrySeedRecord,
  IngestionBatchResult,
  IngestionRepository,
} from "./types.ts";

export interface RunGdeltIngestionOptions extends FetchGdeltOptions {
  repository?: IngestionRepository;
  seedCountries?: boolean;
  seedOnly?: boolean;
  preloadedArticles?: unknown[];
  countryReference?: {
    seeds: CountrySeedRecord[];
    matchers: CountryMatcherEntry[];
  };
  logger?: Pick<Console, "info" | "warn" | "error">;
}

/**
 * End-to-end idempotent GDELT DOC 2.0 ingestion runner.
 * Keeps secrets and persistence strictly server-side.
 */
export async function runGdeltIngestion(
  options: RunGdeltIngestionOptions = {}
): Promise<IngestionBatchResult> {
  const logger = options.logger ?? console;
  const repo = options.repository ?? new SupabaseIngestionRepository();
  const ref = options.countryReference ?? loadCountryReferenceData();

  const result: IngestionBatchResult = {
    sourceId: "",
    countriesSeeded: 0,
    fetched: 0,
    normalized: 0,
    inserted: 0,
    duplicates: 0,
    rejected: 0,
    failed: 0,
    errors: [],
  };

  if (options.seedCountries !== false) {
    result.countriesSeeded = await repo.seedCountries(ref.seeds);
    logger.info(
      `[kosmos:ingest] Verified ${result.countriesSeeded} countries in Supabase.`
    );
  }

  result.sourceId = await repo.ensureGdeltSource();
  logger.info(
    `[kosmos:ingest] Registered GDELT source (${result.sourceId}).`
  );

  if (options.seedOnly) {
    return result;
  }

  const rawArticles =
    options.preloadedArticles ?? (await fetchGdeltDocArticles(options));
  result.fetched = rawArticles.length;
  const retrievedAt = new Date();

  logger.info(
    `[kosmos:ingest] Fetched ${rawArticles.length} candidate articles from GDELT DOC 2.0.`
  );

  for (let i = 0; i < rawArticles.length; i++) {
    const rawItem = rawArticles[i];
    const outcome = normalizeGdeltArticle(rawItem, retrievedAt, ref.matchers);

    if (!outcome.ok) {
      result.rejected++;
      result.errors.push({ item: `index:${i}`, message: outcome.reason });
      logger.warn(
        `[kosmos:ingest] Rejected invalid record at index ${i}: ${outcome.reason}`
      );
      continue;
    }

    result.normalized++;

    try {
      const status = await repo.ingestArticle(result.sourceId, outcome.data);
      if (status === "inserted") {
        result.inserted++;
      } else {
        result.duplicates++;
      }
    } catch (err) {
      result.failed++;
      const message = err instanceof Error ? err.message : String(err);
      result.errors.push({
        item: outcome.data.externalItemId,
        message,
      });
      logger.error(
        `[kosmos:ingest] Persistence error for ${outcome.data.externalItemId}: ${message}`
      );
    }
  }

  logger.info(
    `[kosmos:ingest] Batch complete: fetched=${result.fetched}, inserted=${result.inserted}, duplicates=${result.duplicates}, rejected=${result.rejected}, failed=${result.failed}`
  );

  return result;
}
