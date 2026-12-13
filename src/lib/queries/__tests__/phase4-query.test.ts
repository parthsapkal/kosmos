import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAntimeridianSafeArc } from "../../geo/arcs.ts";
import { getBlocById } from "../../data/powermap-blocs.ts";
import {
  BriefingQueryParamsSchema,
  mapRawBriefingRow,
} from "../briefings-dto.ts";
import {
  PowerMapQueryParamsSchema,
  resolveCountryBlocs,
  summarizePowerMapDomains,
} from "../powermap-dto.ts";

describe("PowerMap DTO & bloc helpers", () => {
  it("normalizes PowerMap query params and rejects invalid inputs", () => {
    const parsed = PowerMapQueryParamsSchema.parse({
      country: "ind",
      bloc: "quad",
      domain: "diplomatic",
    });
    assert.equal(parsed.country, "IND");
    assert.equal(parsed.bloc, "quad");
    assert.equal(parsed.domain, "diplomatic");

    assert.throws(() => PowerMapQueryParamsSchema.parse({ country: "XX" }));
    assert.throws(() => PowerMapQueryParamsSchema.parse({ bloc: "fake-bloc" }));
    assert.throws(() =>
      PowerMapQueryParamsSchema.parse({ domain: "influence_score" })
    );
  });

  it("resolves multilateral bloc memberships and summarizes domain counts", () => {
    const usaBlocs = resolveCountryBlocs("USA").map((b) => b.id);
    assert.ok(usaBlocs.includes("nato"));
    assert.ok(usaBlocs.includes("quad"));
    assert.ok(usaBlocs.includes("g7"));
    assert.ok(usaBlocs.includes("unsc-p5"));

    const brics = getBlocById("brics");
    assert.ok(brics?.memberIso3s.includes("IND"));

    const counts = summarizePowerMapDomains([
      { domain: "alliance" },
      { domain: "alliance" },
      { domain: "treaty" },
      { domain: "diplomatic" },
      { domain: "sanction" },
      { domain: "energy" }, // non-powermap domain ignored
    ]);
    assert.deepEqual(counts, {
      alliance: 2,
      treaty: 1,
      diplomatic: 1,
      sanction: 1,
    });
  });
});

describe("World Explained briefings DTO mapping", () => {
  it("validates query params and maps verifiedFacts separately from analysisSections", () => {
    const params = BriefingQueryParamsSchema.parse({ country: "jpn" });
    assert.equal(params.country, "JPN");
    assert.equal(params.limit, 20);

    const dto = mapRawBriefingRow({
      id: "00000000-0000-0000-0000-000000000001",
      slug: "test-briefing",
      title: "Test Briefing",
      subtitle: "Subtitle",
      status: "published",
      verified_facts: [
        {
          statement: "Fact one.",
          sourceName: "UN Comtrade",
          sourceUrl: "https://comtradeplus.un.org/",
          date: "2023",
        },
      ],
      analysis_sections: [
        {
          heading: "Historical Context",
          body: "Context paragraph.",
          perspective: "historical_context",
        },
      ],
      reading_time_minutes: 4,
      published_at: "2026-12-14T00:00:00Z",
      updated_at: "2026-12-14T00:00:00Z",
      is_simulated: false,
      briefing_countries: [
        { country_iso3: "JPN", countries: { iso3: "JPN", name: "Japan" } },
      ],
      briefing_sources: [
        {
          citation_url: "https://comtradeplus.un.org/",
          citation_note: "2023 flow",
          sources: {
            name: "UN Comtrade",
            organization: "UNSD",
            license_type: "UN Open Data",
          },
        },
      ],
      briefing_events: [
        {
          events: {
            id: "00000000-0000-0000-0000-000000000002",
            title: "UN Black Sea update",
            category: "governance",
            occurred_at: "2026-12-10T12:00:00Z",
            location_name: "Black Sea",
            epistemic_status: "unverified_report",
          },
        },
      ],
    });

    assert.equal(dto.verifiedFacts.length, 1);
    assert.equal(dto.analysisSections.length, 1);
    assert.equal(dto.countries[0].name, "Japan");
    assert.equal(dto.sources[0].sourceName, "UN Comtrade");
    assert.equal(dto.linkedEvents[0].epistemicStatus, "unverified_report");
  });
});

describe("buildAntimeridianSafeArc", () => {
  it("splits Pacific arcs cleanly across the ±180° meridian", () => {
    const geom = buildAntimeridianSafeArc([-98.0, 39.0], [138.2, 36.2], 24);
    assert.equal(geom.type, "MultiLineString");
    assert.ok(geom.coordinates.length >= 2);
    for (const seg of geom.coordinates) {
      for (let i = 1; i < seg.length; i += 1) {
        assert.ok(Math.abs(seg[i][0] - seg[i - 1][0]) <= 180);
      }
    }
  });
});
