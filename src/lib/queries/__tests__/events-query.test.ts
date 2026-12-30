import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EventQueryParamsSchema, mapRawEventRow } from "../event-dto.ts";
import { getCategoryMeta } from "../../data/event-categories.ts";
import { computeEventImportanceScore, getImportanceTier } from "../../data/event-importance.ts";

describe("Events query parameter validation & DTO mapping", () => {
  it("validates and normalizes valid query params", () => {
    const parsed = EventQueryParamsSchema.safeParse({
      category: "disaster",
      epistemicStatus: "verified_fact",
      country: "fra",
      days: "7",
      limit: "500",
    });

    assert.equal(parsed.success, true);
    if (!parsed.success) return;
    assert.equal(parsed.data.category, "disaster");
    assert.equal(parsed.data.country, "FRA");
    assert.equal(parsed.data.days, 7);
    assert.equal(parsed.data.limit, 500);
    assert.equal(parsed.data.offset, 0);
    assert.equal(parsed.data.sort, "recent");

    const importanceParsed = EventQueryParamsSchema.safeParse({
      sort: "importance",
      priority: "high",
    });
    assert.equal(importanceParsed.success, true);
    if (importanceParsed.success) {
      assert.equal(importanceParsed.data.sort, "importance");
      assert.equal(importanceParsed.data.priority, "high");
    }
  });

  it("rejects malformed ISO3 country codes or out-of-range limits", () => {
    const badCountry = EventQueryParamsSchema.safeParse({ country: "FR" });
    const badLimit = EventQueryParamsSchema.safeParse({ limit: "999" });

    assert.equal(badCountry.success, false);
    assert.equal(badLimit.success, false);
  });

  it("maps nested Supabase event joins into EventRecordDto cleanly", () => {
    const dto = mapRawEventRow({
      id: "evt-1",
      title: "Bilateral maritime talks held in Muscat",
      summary: "Unverified media report indexed by GDELT DOC 2.0.",
      category: "diplomacy",
      severity_level: null,
      occurred_at: "2026-12-12T20:00:00Z",
      published_at: "2026-12-12T20:00:00Z",
      lat: null,
      lng: null,
      location_name: null,
      location_precision: null,
      epistemic_status: "unverified_report",
      is_simulated: false,
      event_countries: [
        { role: "actor", countries: { iso3: "OMN", name: "Oman" } },
      ],
      event_sources: [
        {
          id: "src-link-1",
          original_url: "https://reuters.com/world/muscat-talks",
          original_title: "Bilateral maritime talks held in Muscat",
          publisher_domain: "reuters.com",
          language: "English",
          source_published_at: "2026-12-12T20:00:00Z",
          fetched_at: "2026-12-12T20:05:00Z",
          sources: {
            name: "GDELT Project DOC 2.0",
            organization: "The GDELT Project",
            reliability_tier: "news_aggregator",
          },
        },
      ],
    });

    assert.equal(dto.countries[0]?.iso3, "OMN");
    assert.equal(dto.sources[0]?.publisherDomain, "reuters.com");
    assert.equal(dto.epistemicStatus, "unverified_report");
    assert.ok(dto.importanceScore >= 30 && dto.importanceScore <= 99);

    const highScore = computeEventImportanceScore({
      category: "conflict",
      epistemicStatus: "verified_fact",
      title: "Missile airstrike hits border port during military crisis",
      summary: "Multi-nation security escalation reported.",
      countryCount: 2,
      locationPrecision: "city",
    });
    const lowScore = computeEventImportanceScore({
      category: "governance",
      epistemicStatus: "unverified_report",
      title: "Parliamentary committee schedules routine session",
      summary: "Administrative agenda update.",
      countryCount: 1,
      locationPrecision: "country",
    });
    assert.ok(highScore >= 70);
    assert.equal(getImportanceTier(highScore), "high");
    assert.ok(lowScore < 45);
    assert.equal(getImportanceTier(lowScore), "standard");

    // Unknown categories must fall back to neutral slate governance, never pink
    assert.equal(getCategoryMeta("unknown" as never).id, "governance");
  });
});
