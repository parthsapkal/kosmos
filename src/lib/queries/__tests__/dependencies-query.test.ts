import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getCommodityByHsCode } from "../../data/dependency-commodities.ts";
import { parseOwidPrimaryEnergyCsv } from "../../ingestion/owid-energy.ts";
import { normalizeComtradeImportRows } from "../../ingestion/un-comtrade.ts";
import {
  parseWorldBankIndicatorPayload,
  WORLD_BANK_INDICATORS,
} from "../../ingestion/world-bank.ts";
import {
  computeFlowShares,
  DependencyQueryParamsSchema,
} from "../dependencies-dto.ts";

describe("DependencyQueryParamsSchema", () => {
  it("applies defaults and normalizes lowercase country codes", () => {
    const parsed = DependencyQueryParamsSchema.parse({ country: "ind" });
    assert.equal(parsed.country, "IND");
    assert.equal(parsed.hsCode, "2709");
    assert.equal(parsed.direction, "imports");
    assert.equal(parsed.limit, 12);
  });

  it("rejects invalid ISO3 country codes and unsupported HS codes", () => {
    assert.throws(() =>
      DependencyQueryParamsSchema.parse({ country: "INVALID" })
    );
    assert.throws(() =>
      DependencyQueryParamsSchema.parse({ hsCode: "9999" })
    );
  });
});

describe("computeFlowShares", () => {
  it("sorts flows descending and computes partner shares and top-3 concentration", () => {
    const { items, concentration } = computeFlowShares([
      { metricValue: 200, partnerName: "Norway" },
      { metricValue: 500, partnerName: "Canada" },
      { metricValue: 200, partnerName: "Mexico" },
      { metricValue: 100, partnerName: "Brazil" },
    ]);

    assert.equal(items[0].partnerName, "Canada");
    assert.equal(items[0].sharePct, 50);
    assert.equal(concentration.trackedTotalValue, 1000);
    assert.equal(concentration.partnerCount, 4);
    assert.equal(concentration.top1PartnerName, "Canada");
    assert.equal(concentration.top1SharePct, 50);
    assert.equal(concentration.top3SharePct, 90);
  });
});

describe("World Bank & OWID parsers", () => {
  it("parses valid World Bank indicator rows and filters invalid/null entries", () => {
    const validIso3Set = new Set(["USA", "IND"]);
    const payload = [
      { page: 1 },
      [
        { countryiso3code: "USA", date: "2024", value: 25.016 },
        { countryiso3code: "WLD", date: "2024", value: 58.1 }, // aggregate excluded
        { countryiso3code: "IND", date: "2024", value: null }, // null excluded
      ],
    ];

    const spec = WORLD_BANK_INDICATORS[0];
    const rows = parseWorldBankIndicatorPayload(payload, spec, validIso3Set);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].countryIso3, "USA");
    assert.equal(rows[0].periodYear, 2024);
    assert.equal(rows[0].metricValue, 25.016);
  });

  it("keeps only the latest valid year per ISO3 from OWID primary energy CSV", () => {
    const validIso3Set = new Set(["DEU", "JPN"]);
    const csv = [
      "entity,code,year,primary_energy_consumption",
      "World,,2024,170000",
      "Germany,DEU,2022,3100.5",
      "Germany,DEU,2024,2789.883",
      "Japan,JPN,2024,4578.486",
    ].join("\n");

    const rows = parseOwidPrimaryEnergyCsv(csv, validIso3Set);
    assert.equal(rows.length, 2);
    const deu = rows.find((r) => r.countryIso3 === "DEU");
    assert.equal(deu?.periodYear, 2024);
    assert.equal(deu?.metricValue, 2789.883);
  });
});

describe("normalizeComtradeImportRows", () => {
  it("maps partner codes to exporter -> importer flows and filters self-trade/World", () => {
    const commodity = getCommodityByHsCode("2709");
    assert.ok(commodity);

    const partnerIso3ByCode = new Map<number, string>([
      [124, "CAN"],
      [484, "MEX"],
      [842, "USA"],
    ]);
    const validIso3Set = new Set(["CAN", "MEX", "USA"]);

    const normalized = normalizeComtradeImportRows({
      rows: [
        { partnerCode: 0, primaryValue: 999999 }, // World omitted
        { partnerCode: 842, primaryValue: 1234 }, // self-trade omitted
        { partnerCode: 484, primaryValue: 20_000_000 },
        { partnerCode: 124, primaryValue: 97_000_000 },
      ],
      importerIso3: "USA",
      commodity,
      periodYear: 2023,
      partnerIso3ByCode,
      validIso3Set,
      sourceQueryUrl: "https://comtradeplus.un.org/test",
      topPartners: 5,
    });

    assert.equal(normalized.length, 2);
    assert.equal(normalized[0].sourceIso3, "CAN");
    assert.equal(normalized[0].targetIso3, "USA");
    assert.equal(normalized[0].epistemicStatus, "verified_fact");
    assert.equal(normalized[0].isSimulated, false);
  });
});
