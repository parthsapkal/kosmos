import { GdeltDocResponseSchema } from "./types.ts";

export interface FetchGdeltOptions {
  query?: string;
  maxRecords?: number;
  timespan?: string;
  sourceLang?: string;
  timeoutMs?: number;
  retries?: number;
}

export class GdeltFetchError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number, cause?: unknown) {
    super(message, { cause });
    this.name = "GdeltFetchError";
    this.statusCode = statusCode;
  }
}

const DEFAULT_GEOPOLITICAL_QUERY =
  "(diplomacy OR ceasefire OR sanctions OR election OR treaty OR summit OR conflict)";

/**
 * Fetches a bounded batch of recent geopolitical article metadata from the GDELT DOC 2.0 API.
 */
export async function fetchGdeltDocArticles(
  options: FetchGdeltOptions = {}
): Promise<unknown[]> {
  const query = options.query?.trim() || DEFAULT_GEOPOLITICAL_QUERY;
  const maxRecords = Math.min(Math.max(options.maxRecords ?? 15, 1), 50);
  const timespan = options.timespan?.trim() || "24h";
  const timeoutMs = options.timeoutMs ?? 15000;
  const retries = options.retries ?? 1;

  const fullQuery = options.sourceLang
    ? `${query} sourcelang:${options.sourceLang}`
    : query;

  const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  url.searchParams.set("query", fullQuery);
  url.searchParams.set("mode", "ArtList");
  url.searchParams.set("maxrecords", String(maxRecords));
  url.searchParams.set("timespan", timespan);
  url.searchParams.set("sort", "datedesc");
  url.searchParams.set("format", "json");

  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "KOSMOS-Intelligence-Ingestor/0.1",
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const bodyPreview = (await response.text().catch(() => "")).slice(
          0,
          200
        );
        throw new GdeltFetchError(
          `GDELT API returned HTTP ${response.status}: ${bodyPreview || response.statusText}`,
          response.status
        );
      }

      const rawText = await response.text();
      let jsonPayload: unknown;
      try {
        jsonPayload = JSON.parse(rawText);
      } catch (parseErr) {
        throw new GdeltFetchError(
          `GDELT API returned non-JSON response: ${rawText.slice(0, 160)}`,
          response.status,
          parseErr
        );
      }

      const parsed = GdeltDocResponseSchema.safeParse(jsonPayload);
      if (!parsed.success) {
        throw new GdeltFetchError(
          `Unexpected GDELT API payload structure: ${parsed.error.message}`,
          response.status
        );
      }

      return parsed.data.articles;
    } catch (err) {
      lastError = err;
      const isNonRetryable =
        err instanceof GdeltFetchError &&
        err.statusCode !== undefined &&
        err.statusCode >= 400 &&
        err.statusCode < 500 &&
        err.statusCode !== 429;

      if (isNonRetryable || attempt >= retries) {
        break;
      }

      const delayMs = 750 * (attempt + 1);
      await new Promise((r) => setTimeout(r, delayMs));
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastError instanceof GdeltFetchError) {
    throw lastError;
  }

  const message =
    lastError instanceof Error ? lastError.message : String(lastError);
  throw new GdeltFetchError(
    `Failed to reach GDELT DOC 2.0 API: ${message}`,
    undefined,
    lastError
  );
}
