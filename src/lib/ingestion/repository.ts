import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdminClient } from "../supabase/admin.ts";
import { GDELT_SOURCE_RECORD } from "./seed-reference.ts";
import type {
  CountrySeedRecord,
  IngestionRepository,
  NormalizedGdeltArticle,
  SourceSeedRecord,
} from "./types.ts";

export class IngestionPersistenceError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string, cause?: unknown) {
    super(message, { cause });
    this.name = "IngestionPersistenceError";
    this.code = code;
  }
}

export class SupabaseIngestionRepository implements IngestionRepository {
  private readonly supabase: SupabaseClient;

  constructor(supabaseClient?: SupabaseClient) {
    this.supabase = supabaseClient ?? getSupabaseAdminClient();
  }

  async ensureGdeltSource(): Promise<string> {
    return this.ensureSource(GDELT_SOURCE_RECORD);
  }

  async ensureSource(source: SourceSeedRecord): Promise<string> {
    const { data, error } = await this.supabase
      .from("sources")
      .upsert(source, { onConflict: "name" })
      .select("id")
      .single();

    if (error || !data?.id) {
      throw new IngestionPersistenceError(
        `Failed to register source "${source.name}" in Supabase: ${error?.message ?? "no ID returned"}`,
        error?.code,
        error
      );
    }

    return data.id as string;
  }

  async seedCountries(countries: CountrySeedRecord[]): Promise<number> {
    if (countries.length === 0) return 0;

    const batchSize = 100;
    let total = 0;

    for (let i = 0; i < countries.length; i += batchSize) {
      const chunk = countries.slice(i, i + batchSize).map((c) => ({
        iso3: c.iso3,
        iso2: c.iso2,
        name: c.name,
        official_name: c.officialName,
        region: c.region,
        subregion: c.subregion,
        centroid_lat: c.centroidLat,
        centroid_lng: c.centroidLng,
      }));

      const { error } = await this.supabase
        .from("countries")
        .upsert(chunk, { onConflict: "iso3" });

      if (error) {
        throw new IngestionPersistenceError(
          `Failed to seed countries batch: ${error.message}`,
          error.code,
          error
        );
      }
      total += chunk.length;
    }

    return total;
  }

  async ingestArticle(
    sourceId: string,
    article: NormalizedGdeltArticle
  ): Promise<"inserted" | "duplicate"> {
    const { data: existingSource, error: lookupError } = await this.supabase
      .from("event_sources")
      .select("id")
      .eq("source_id", sourceId)
      .eq("external_item_id", article.externalItemId)
      .maybeSingle();

    if (lookupError) {
      throw new IngestionPersistenceError(
        `Failed to check duplicate event_sources row: ${lookupError.message}`,
        lookupError.code,
        lookupError
      );
    }

    if (existingSource) {
      await this.supabase
        .from("event_sources")
        .update({ fetched_at: article.fetchedAt.toISOString() })
        .eq("id", existingSource.id);
      return "duplicate";
    }

    const { data: insertedEvent, error: eventError } = await this.supabase
      .from("events")
      .insert({
        title: article.title,
        summary: article.summary,
        category: article.category,
        occurred_at: article.occurredAt.toISOString(),
        published_at: article.publishedAt.toISOString(),
        lat: article.lat ?? null,
        lng: article.lng ?? null,
        location_name: article.locationName ?? null,
        location_precision: article.locationPrecision ?? null,
        epistemic_status: article.epistemicStatus,
        is_simulated: article.isSimulated,
        external_id: article.externalId,
      })
      .select("id")
      .single();

    if (eventError) {
      if (eventError.code === "23505") {
        return "duplicate";
      }
      throw new IngestionPersistenceError(
        `Failed to insert event "${article.externalId}": ${eventError.message}`,
        eventError.code,
        eventError
      );
    }

    const eventId = insertedEvent.id as string;

    const { error: sourceError } = await this.supabase
      .from("event_sources")
      .insert({
        event_id: eventId,
        source_id: sourceId,
        original_url: article.originalUrl,
        original_title: article.title,
        publisher_domain: article.publisherDomain,
        language: article.language,
        external_item_id: article.externalItemId,
        metadata: article.publisherCountry
          ? { publisherCountry: article.publisherCountry }
          : null,
        source_published_at: article.publishedAt.toISOString(),
        fetched_at: article.fetchedAt.toISOString(),
      });

    if (sourceError) {
      // Never leave an unattributed event without a source link
      await this.supabase.from("events").delete().eq("id", eventId);
      if (sourceError.code === "23505") {
        return "duplicate";
      }
      throw new IngestionPersistenceError(
        `Failed to insert event_sources for "${article.externalItemId}": ${sourceError.message}`,
        sourceError.code,
        sourceError
      );
    }

    if (article.countryIso3s.length > 0) {
      const countryLinks = article.countryIso3s.map((iso3) => ({
        event_id: eventId,
        country_iso3: iso3,
        // Provisional headline entity tag until Phase 2 Task 2 geocoding/event coding
        role: "actor",
      }));

      const { error: countryError } = await this.supabase
        .from("event_countries")
        .upsert(countryLinks, {
          onConflict: "event_id,country_iso3,role",
          ignoreDuplicates: true,
        });

      if (countryError) {
        throw new IngestionPersistenceError(
          `Failed to link event_countries for "${article.externalId}": ${countryError.message}`,
          countryError.code,
          countryError
        );
      }
    }

    return "inserted";
  }
}
