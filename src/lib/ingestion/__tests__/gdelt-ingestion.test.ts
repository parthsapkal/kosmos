import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchGdeltDocArticles, GdeltFetchError } from "../gdelt.ts";
import { extractHeadMeta, parseGdeltV2CsvRows } from "../gdelt-v2-events.ts";
import { isPathAllowedByRobotsTxt } from "../robots.ts";
import { runGdeltIngestion } from "../ingest-gdelt.ts";
import {
  IngestionPersistenceError,
  SupabaseIngestionRepository,
} from "../repository.ts";
import { loadCountryReferenceData } from "../seed-reference.ts";
import { resolveHeadlineGeography } from "../location-resolver.ts";
import {
  canonicalizeArticleUrl,
  classifyGdeltTitleCategory,
  normalizeGdeltArticle,
  parseGdeltSeenDate,
  truncateAtBoundary,
} from "../normalize.ts";
import {
  parseGdacsRssXml,
  parseNasaEonetJson,
  parseUsgsGeoJson,
} from "../physical-crisis-feeds.ts";
import { parseUnNewsRssXml } from "../un-news.ts";
import type {
  CountrySeedRecord,
  IngestionRepository,
  NormalizedGdeltArticle,
} from "../types.ts";

class InMemoryIngestionRepository implements IngestionRepository {
  sourceId = "00000000-0000-4000-8000-000000000001";
  countries = new Map<string, CountrySeedRecord>();
  events = new Map<string, NormalizedGdeltArticle>();
  eventSources = new Map<string, NormalizedGdeltArticle>();

  async ensureGdeltSource(): Promise<string> {
    return this.sourceId;
  }

  async seedCountries(rows: CountrySeedRecord[]): Promise<number> {
    for (const row of rows) {
      this.countries.set(row.iso3, row);
    }
    return rows.length;
  }

  async ingestArticle(
    sourceId: string,
    article: NormalizedGdeltArticle
  ): Promise<"inserted" | "duplicate"> {
    const key = `${sourceId}:${article.externalItemId}`;
    if (this.eventSources.has(key) || this.events.has(article.externalId)) {
      return "duplicate";
    }
    this.events.set(article.externalId, article);
    this.eventSources.set(key, article);
    return "inserted";
  }
}

describe("GDELT DOC 2.0 normalization & epistemic rules", () => {
  const countryRef = loadCountryReferenceData();

  it("normalizes a valid article, strips tracking params, and marks it unverified_report", () => {
    const retrievedAt = new Date("2026-12-12T22:15:00.000Z");
    const raw = {
      url: "https://www.reuters.com/world/europe/france-germany-diplomatic-summit-2026-12-12/?utm_source=gdelt&utm_medium=rss",
      title: "France and Germany hold diplomatic summit on European defense treaty",
      seendate: "20261212T214500Z",
      domain: "reuters.com",
      language: "English",
      sourcecountry: "United Kingdom",
    };

    const outcome = normalizeGdeltArticle(raw, retrievedAt, countryRef.matchers);
    assert.equal(outcome.ok, true);
    if (!outcome.ok) return;

    assert.equal(
      outcome.data.originalUrl,
      "https://www.reuters.com/world/europe/france-germany-diplomatic-summit-2026-12-12"
    );
    assert.equal(outcome.data.publisherDomain, "reuters.com");
    assert.equal(outcome.data.language, "English");
    assert.equal(outcome.data.publisherCountry, "United Kingdom");
    assert.equal(
      outcome.data.publishedAt.toISOString(),
      "2026-12-12T21:45:00.000Z"
    );
    assert.equal(
      outcome.data.fetchedAt.toISOString(),
      "2026-12-12T22:15:00.000Z"
    );
    assert.equal(outcome.data.epistemicStatus, "unverified_report");
    assert.equal(outcome.data.isSimulated, false);
    assert.equal(outcome.data.category, "diplomacy");
    assert.ok(outcome.data.countryIso3s.includes("FRA"));
    assert.ok(outcome.data.countryIso3s.includes("DEU"));
    // Must NOT invent GBR from publisher sourcecountry when title doesn't mention UK
    assert.equal(outcome.data.countryIso3s.includes("GBR"), false);
  });

  it("rejects invalid or incomplete records without crashing", () => {
    const retrievedAt = new Date("2026-12-12T22:15:00.000Z");

    const invalidCases = [
      { url: "", title: "Missing URL", seendate: "20261212T214500Z", domain: "bbc.co.uk" },
      { url: "javascript:alert(1)", title: "Bad scheme", seendate: "20261212T214500Z", domain: "bbc.co.uk" },
      { url: "https://example.com/a", title: "   ", seendate: "20261212T214500Z", domain: "example.com" },
      { url: "https://example.com/b", title: "Bad date", seendate: "20260230T120000Z", domain: "example.com" },
      { url: "https://example.com/c", title: "Missing domain", seendate: "20261212T214500Z", domain: "" },
    ];

    for (const item of invalidCases) {
      const res = normalizeGdeltArticle(item, retrievedAt, countryRef.matchers);
      assert.equal(res.ok, false);
    }

    assert.equal(parseGdeltSeenDate("not-a-date"), null);
    assert.throws(() => canonicalizeArticleUrl("ftp://example.com/file"));
    assert.equal(classifyGdeltTitleCategory("OPEC crude oil output talks"), "energy_resource");
  });
});

describe("GDELT ingestion pipeline idempotency & error handling", () => {
  const silentLogger = {
    info: () => {},
    warn: () => {},
    error: () => {},
  };

  it("ingests valid articles once and skips duplicates on re-ingestion", async () => {
    const repo = new InMemoryIngestionRepository();
    const countryRef = loadCountryReferenceData();

    const batch1 = [
      {
        url: "https://apnews.com/article/trade-summit-brazil-argentina?utm_source=feed",
        title: "Brazil and Argentina sign bilateral trade deal",
        seendate: "20261212T180000Z",
        domain: "apnews.com",
        language: "English",
        sourcecountry: "United States",
      },
      {
        url: "not-a-url",
        title: "Broken record",
        seendate: "20261212T180000Z",
        domain: "broken.example",
      },
    ];

    const firstRun = await runGdeltIngestion({
      repository: repo,
      countryReference: countryRef,
      preloadedArticles: batch1,
      logger: silentLogger,
    });

    assert.equal(firstRun.fetched, 2);
    assert.equal(firstRun.normalized, 1);
    assert.equal(firstRun.inserted, 1);
    assert.equal(firstRun.duplicates, 0);
    assert.equal(firstRun.rejected, 1);
    assert.equal(repo.events.size, 1);
    assert.equal(repo.eventSources.size, 1);

    const batch2 = [
      {
        url: "https://apnews.com/article/trade-summit-brazil-argentina/",
        title: "Brazil and Argentina sign bilateral trade deal",
        seendate: "20261212T180000Z",
        domain: "apnews.com",
        language: "English",
        sourcecountry: "United States",
      },
    ];

    const secondRun = await runGdeltIngestion({
      repository: repo,
      countryReference: countryRef,
      preloadedArticles: batch2,
      logger: silentLogger,
    });

    assert.equal(secondRun.inserted, 0);
    assert.equal(secondRun.duplicates, 1);
    assert.equal(repo.events.size, 1);
    assert.equal(repo.eventSources.size, 1);
  });

  it("records persistence errors without aborting remaining articles", async () => {
    const countryRef = loadCountryReferenceData();
    const failingRepo: IngestionRepository = {
      ensureGdeltSource: async () => "source-1",
      seedCountries: async () => 177,
      ingestArticle: async (_sourceId, article) => {
        if (article.title.includes("Failing")) {
          throw new IngestionPersistenceError("Simulated Supabase write failure", "42501");
        }
        return "inserted";
      },
    };

    const result = await runGdeltIngestion({
      repository: failingRepo,
      countryReference: countryRef,
      preloadedArticles: [
        {
          url: "https://example.org/failing-article",
          title: "Failing persistence test item",
          seendate: "20261212T180000Z",
          domain: "example.org",
        },
        {
          url: "https://example.org/succeeding-article",
          title: "Succeeding election ballot update",
          seendate: "20261212T180500Z",
          domain: "example.org",
        },
      ],
      logger: silentLogger,
    });

    assert.equal(result.failed, 1);
    assert.equal(result.inserted, 1);
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0].message, /Simulated Supabase write failure/);
  });

  it("handles GDELT HTTP errors and rolls back orphaned event on Supabase event_sources failure", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response("Service Unavailable", { status: 503 })) as typeof fetch;

    try {
      await assert.rejects(
        () => fetchGdeltDocArticles({ maxRecords: 3, retries: 0 }),
        (err: unknown) =>
          err instanceof GdeltFetchError && err.statusCode === 503
      );
    } finally {
      globalThis.fetch = originalFetch;
    }

    let deletedEventId: string | null = null;
    const mockSupabase = {
      from(table: string) {
        if (table === "event_sources") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
            }),
            insert: async () => ({
              error: { message: "violates FK constraint", code: "23503" },
            }),
          };
        }
        if (table === "events") {
          return {
            insert: () => ({
              select: () => ({
                single: async () => ({ data: { id: "evt-123" }, error: null }),
              }),
            }),
            delete: () => ({
              eq: async (_col: string, val: string) => {
                deletedEventId = val;
                return { error: null };
              },
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    } as unknown as SupabaseClient;

    const repo = new SupabaseIngestionRepository(mockSupabase);
    const normalized = normalizeGdeltArticle(
      {
        url: "https://example.com/diplomacy-note",
        title: "Diplomacy talks continue in Geneva",
        seendate: "20261212T120000Z",
        domain: "example.com",
      },
      new Date("2026-12-12T13:00:00Z"),
      []
    );

    assert.equal(normalized.ok, true);
    if (!normalized.ok) return;

    await assert.rejects(
      () => repo.ingestArticle("src-1", normalized.data),
      (err: unknown) =>
        err instanceof IngestionPersistenceError && err.code === "23503"
    );
    assert.equal(deletedEventId, "evt-123");
  });
});

describe("GDELT v2 CSV & UN News RSS adapters", () => {
  const countryRef = loadCountryReferenceData();
  const validIso3 = new Set(countryRef.seeds.map((c) => c.iso3));

  it("parses geolocated GDELT v2 CSV rows with coordinates and unverified_report status", () => {
    const cols = new Array(61).fill("");
    cols[6] = "AMNESTY INTERNATIONAL";
    cols[7] = "";
    cols[16] = "ETHIOPIAN";
    cols[17] = "ETH";
    cols[28] = "11";
    cols[52] = "Alamata, Tigray, Ethiopia";
    cols[56] = "12.4183";
    cols[57] = "39.5575";
    cols[59] = "20261212223000";
    cols[60] = "https://example.org/ethiopia-diplomacy-report?utm_source=gdelt";

    const items = parseGdeltV2CsvRows(
      cols.join("\t"),
      validIso3,
      new Date("2026-12-12T22:45:00Z"),
      10
    );

    assert.equal(items.length, 1);
    assert.equal(items[0].epistemicStatus, "unverified_report");
    assert.equal(items[0].lat, 12.4183);
    assert.equal(items[0].lng, 39.5575);
    assert.deepEqual(items[0].countryIso3s, ["ETH"]);
    assert.equal(
      items[0].originalUrl,
      "https://example.org/ethiopia-diplomacy-report"
    );
  });

  it("parses UN News RSS items cleanly without inventing coordinates", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Violence escalates in Haiti as diplomatic talks continue</title>
          <link>https://news.un.org/en/story/2026/12/1168993</link>
          <description>&lt;p&gt;UN officials urge restraint.&lt;/p&gt;</description>
          <pubDate>Fri, 11 Dec 2026 12:00:00 +0000</pubDate>
        </item>
      </channel></rss>`;

    const items = parseUnNewsRssXml(
      xml,
      countryRef.matchers,
      new Date("2026-12-12T22:45:00Z"),
      10
    );

    assert.equal(items.length, 1);
    assert.equal(items[0].epistemicStatus, "corroborated_report");
    assert.equal(items[0].lat, null);
    assert.equal(items[0].lng, null);
    assert.ok(items[0].countryIso3s.includes("HTI"));
  });

  it("parses USGS M4.5+ earthquakes, NASA EONET hazards (excluding prescribed burns), and GDACS alerts", () => {
    const now = new Date("2026-12-26T18:00:00Z");

    const usgsItems = parseUsgsGeoJson(
      {
        features: [
          {
            id: "us7000test",
            properties: {
              mag: 5.2,
              place: "49 km NNE of Chamba, India",
              time: now.getTime(),
              url: "https://earthquake.usgs.gov/earthquakes/eventpage/us7000test",
              title: "M 5.2 - 49 km NNE of Chamba, India",
              status: "reviewed",
              sig: 416,
              tsunami: 0,
            },
            geometry: { coordinates: [76.4055, 32.9365, 21.8] },
          },
        ],
      },
      countryRef.matchers,
      now,
      10
    );

    assert.equal(usgsItems.length, 1);
    assert.equal(usgsItems[0].category, "disaster");
    assert.equal(usgsItems[0].epistemicStatus, "verified_fact");
    assert.ok(usgsItems[0].countryIso3s.includes("IND"));

    const eonetItems = parseNasaEonetJson(
      {
        events: [
          {
            id: "EONET_99",
            title: "Prescribed Fire Rx Texas",
            link: "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_99",
            geometry: [{ type: "Point", coordinates: [-95, 29], date: now.toISOString() }],
          },
          {
            id: "EONET_100",
            title: "Tropical Cyclone 08P",
            link: "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_100",
            categories: [{ title: "Severe Storms" }],
            geometry: [
              {
                type: "Point",
                coordinates: [-148.9, -15.3],
                date: now.toISOString(),
                magnitudeValue: 65,
                magnitudeUnit: "kts",
              },
            ],
          },
        ],
      },
      countryRef.matchers,
      now,
      10
    );

    assert.equal(eonetItems.length, 1);
    assert.equal(eonetItems[0].externalId, "nasa-eonet:EONET_100");
    assert.equal(eonetItems[0].epistemicStatus, "verified_fact");

    const gdacsItems = parseGdacsRssXml(
      `<?xml version="1.0" encoding="utf-8"?>
      <rss version="2.0" xmlns:geo="http://www.w3.org/2003/01/geo/wgs84_pos#" xmlns:gdacs="http://www.gdacs.org">
        <channel><item>
          <title>Orange earthquake (Magnitude 5.1M) in China</title>
          <description>Potentially affecting 20 million in 100km.</description>
          <link>https://www.gdacs.org/report.aspx?eventtype=EQ&amp;eventid=1584449</link>
          <pubDate>Sat, 26 Dec 2026 09:18:16 GMT</pubDate>
          <geo:lat>29.08</geo:lat>
          <geo:long>105.63</geo:long>
          <gdacs:country>China</gdacs:country>
          <gdacs:alertlevel>Orange</gdacs:alertlevel>
          <gdacs:eventtype>EQ</gdacs:eventtype>
          <gdacs:eventid>1584449</gdacs:eventid>
        </item></channel>
      </rss>`,
      countryRef.matchers,
      now,
      10
    );

    assert.equal(gdacsItems.length, 1);
    assert.equal(gdacsItems[0].category, "humanitarian");
    assert.equal(gdacsItems[0].epistemicStatus, "corroborated_report");
    assert.ok(gdacsItems[0].countryIso3s.includes("CHN"));
  });

  it("re-anchors mismatched GDELT ActionGeo coordinates and cleans boundary truncation", () => {
    const countryByIso3 = new Map(countryRef.seeds.map((c) => [c.iso3, c]));

    const kyivFixed = resolveHeadlineGeography({
      title: "Russia hits Kyiv with missiles after Christmas truce ends",
      description: "Missile strikes killed one person in Ukraine's capital.",
      currentLat: 60.4858,
      currentLng: 21.8067,
      currentLocationName: "Antti, Southwest Finland, Finland",
      currentLocationPrecision: "city",
      currentCountryIso3s: ["FIN"],
      countryByIso3,
      matchers: countryRef.matchers,
    });

    assert.equal(kyivFixed.reanchored, true);
    assert.equal(kyivFixed.locationName, "Kyiv, Ukraine");
    assert.ok(kyivFixed.countryIso3s.includes("UKR"));

    const beirutFixed = resolveHeadlineGeography({
      title: "Hezbollah's top military commander killed in Israeli air strike",
      description: "The strike hit south of Beirut early Sunday.",
      currentLat: 32,
      currentLng: 53,
      currentLocationName: "Iran",
      currentLocationPrecision: "country",
      currentCountryIso3s: ["IRN"],
      countryByIso3,
      matchers: countryRef.matchers,
    });

    assert.equal(beirutFixed.reanchored, true);
    assert.equal(beirutFixed.locationName, "Beirut, Lebanon");
    assert.ok(beirutFixed.countryIso3s.includes("LBN"));

    const clipped = truncateAtBoundary(
      "Kuwait urged Baghdad to prevent its territory from being used as a staging ground for regional attacks.",
      78
    );
    assert.equal(clipped.endsWith(" as a..."), false);

    // Same-country & dateline upgrade: "India" (20, 77 Washim border) -> "New Delhi, India"
    const modiDelhiFixed = resolveHeadlineGeography({
      title: "Modi discusses leveraging FTAs to unlock new opportunities, accelerating exports with EAC",
      description: "NEW DELHI, Dec 28 : Prime Minister Narendra Modi on Monday said that trade momentum remains strong.",
      currentLat: 20,
      currentLng: 77,
      currentLocationName: "India",
      currentLocationPrecision: "country",
      currentCountryIso3s: ["IND"],
      countryByIso3,
      matchers: countryRef.matchers,
    });
    assert.equal(modiDelhiFixed.reanchored, true);
    assert.equal(modiDelhiFixed.locationName, "New Delhi, India");
    assert.equal(modiDelhiFixed.locationPrecision, "city");
    assert.equal(modiDelhiFixed.lat, 28.6139);

    // Same-country city override: "PM Modi In Delhi" pinned to Mumbai -> "New Delhi, India"
    const delhiOverMumbai = resolveHeadlineGeography({
      title: "Praful Patel Meets PM Modi In Delhi Amid Speculation About NCP",
      description: "MP Praful Patel met Prime Minister Narendra Modi in Delhi on Tuesday.",
      currentLat: 18.975,
      currentLng: 72.8258,
      currentLocationName: "Mumbai, Maharashtra, India",
      currentLocationPrecision: "city",
      currentCountryIso3s: ["IND"],
      countryByIso3,
      matchers: countryRef.matchers,
    });
    assert.equal(delhiOverMumbai.reanchored, true);
    assert.equal(delhiOverMumbai.locationName, "New Delhi, India");
    assert.equal(delhiOverMumbai.locationPrecision, "city");

    // State/region breakdown: "Assam artist..." mis-pinned to "Nagaon, Maharashtra, India" -> "Assam, India"
    const assamRegionFixed = resolveHeadlineGeography({
      title: "Assam artist Sujit Das honoured for preserving traditional manuscript painting",
      description: "Artist Sujit Das from Assam's Nagaon district received the national honour.",
      currentLat: 17.4667,
      currentLng: 73.6167,
      currentLocationName: "Nagaon, Maharashtra, India",
      currentLocationPrecision: "city",
      currentCountryIso3s: ["IND"],
      countryByIso3,
      matchers: countryRef.matchers,
    });
    assert.equal(assamRegionFixed.reanchored, true);
    assert.equal(assamRegionFixed.locationName, "Assam, India");
    assert.equal(assamRegionFixed.locationPrecision, "region");

    // Truly national-only India item normalizes raw (20, 77) centroid to clean national hub
    const nationalHubFixed = resolveHeadlineGeography({
      title: "India trade outlook for 2027 highlights manufacturing exports",
      description: "A nationwide review of export corridors showed steady industrial expansion.",
      currentLat: 20,
      currentLng: 77,
      currentLocationName: "India",
      currentLocationPrecision: "country",
      currentCountryIso3s: ["IND"],
      countryByIso3,
      matchers: countryRef.matchers,
    });
    assert.equal(nationalHubFixed.reanchored, true);
    assert.equal(nationalHubFixed.locationName, "India");
    assert.equal(nationalHubFixed.locationPrecision, "country");
    assert.equal(nationalHubFixed.lat, 28.6139);
  });

  it("enforces robots.txt, nosnippet, and <head>-only preview extraction without body scraping", () => {
    const robotsTxt = `
      User-agent: *
      Disallow: /private/

      User-agent: KOSMOS-Metadata-Bot
      Disallow: /world/
      Allow: /world/public-brief
    `;

    assert.equal(isPathAllowedByRobotsTxt(robotsTxt, "/world/article-1"), false);
    assert.equal(isPathAllowedByRobotsTxt(robotsTxt, "/world/public-brief"), true);
    assert.equal(isPathAllowedByRobotsTxt(robotsTxt, "/news/global-1"), true);

    const nosnippetHtml = `
      <html><head>
        <meta name="robots" content="index, nosnippet" />
        <meta property="og:title" content="Restricted article title" />
        <meta name="description" content="This snippet must not be extracted when nosnippet is set by publisher." />
      </head><body><p>Body paragraph that should never be scraped.</p></body></html>
    `;
    const restricted = extractHeadMeta(nosnippetHtml);
    assert.equal(restricted.description, null);

    const bodyOnlyHtml = `
      <html><head>
        <title>Headline Without Meta Preview | Example News</title>
      </head><body>
        <p>Long copyrighted body paragraph exceeding seventy characters that must never be scraped by KOSMOS.</p>
      </body></html>
    `;
    const bodyOnly = extractHeadMeta(bodyOnlyHtml);
    assert.equal(bodyOnly.description, null);
  });
});
