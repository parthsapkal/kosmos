import { z } from "zod";
import {
  STRATEGIC_COMMODITIES,
  type StrategicCommoditySpec,
} from "../data/dependency-commodities.ts";
import type { RelationshipDomain } from "../../types/kosmos.ts";

export interface NormalizedTradeRelationship {
  sourceIso3: string; // Exporter
  targetIso3: string; // Importer
  domain: RelationshipDomain;
  relationshipType: string;
  directionality: "directed";
  metricValue: number;
  metricUnit: "USD";
  periodYear: number;
  epistemicStatus: "verified_fact";
  isSimulated: false;
  originalUrl: string;
}

const COMTRADE_REPORTERS_URL =
  "https://comtradeapi.un.org/files/v1/app/reference/Reporters.json";
const COMTRADE_PARTNERS_URL =
  "https://comtradeapi.un.org/files/v1/app/reference/partnerAreas.json";

export const DEFAULT_COMTRADE_REPORTERS = [
  "USA",
  "CHN",
  "IND",
  "DEU",
  "JPN",
  "KOR",
  "GBR",
  "FRA",
  "BRA",
  "ITA",
];

const ComtradeDataRowSchema = z.object({
  reporterCode: z.number().int().optional(),
  partnerCode: z.number().int(),
  primaryValue: z.number().nullable(),
  refYear: z.number().int().optional(),
});

interface ComtradeReporterEntry {
  id: number;
  reporterCodeIsoAlpha3?: string;
  text?: string;
}

interface ComtradePartnerEntry {
  id: number;
  PartnerCodeIsoAlpha3?: string;
  isGroup?: boolean;
}

export async function fetchComtradeCodeMaps(timeoutMs = 15000): Promise<{
  reporterCodeByIso3: Map<string, number>;
  partnerIso3ByCode: Map<number, string>;
}> {
  const [repRes, partRes] = await Promise.all([
    fetch(COMTRADE_REPORTERS_URL, { signal: AbortSignal.timeout(timeoutMs) }),
    fetch(COMTRADE_PARTNERS_URL, { signal: AbortSignal.timeout(timeoutMs) }),
  ]);

  if (!repRes.ok || !partRes.ok) {
    throw new Error(
      `Failed to load UN Comtrade reference tables (${repRes.status}/${partRes.status})`
    );
  }

  const repJson = (await repRes.json()) as { results?: ComtradeReporterEntry[] };
  const partJson = (await partRes.json()) as {
    results?: ComtradePartnerEntry[];
  };

  const reporterCodeByIso3 = new Map<string, number>();
  for (const r of repJson.results ?? []) {
    const iso3 = r.reporterCodeIsoAlpha3?.trim().toUpperCase();
    // Skip historical entities like "(...1974)"
    if (!iso3 || iso3.length !== 3 || (r.text && /\(\.\.\.\d{4}\)/.test(r.text))) {
      continue;
    }
    if (!reporterCodeByIso3.has(iso3)) {
      reporterCodeByIso3.set(iso3, r.id);
    }
  }

  const partnerIso3ByCode = new Map<number, string>();
  for (const p of partJson.results ?? []) {
    if (p.isGroup || p.id === 0) continue;
    const iso3 = p.PartnerCodeIsoAlpha3?.trim().toUpperCase();
    if (iso3 && iso3.length === 3 && iso3 !== "W00") {
      partnerIso3ByCode.set(p.id, iso3);
    }
  }

  return { reporterCodeByIso3, partnerIso3ByCode };
}

export function normalizeComtradeImportRows(options: {
  rows: unknown[];
  importerIso3: string;
  commodity: StrategicCommoditySpec;
  periodYear: number;
  partnerIso3ByCode: Map<number, string>;
  validIso3Set: Set<string>;
  sourceQueryUrl: string;
  topPartners?: number;
}): NormalizedTradeRelationship[] {
  const topN = options.topPartners ?? 10;
  const byExporter = new Map<string, number>();

  for (const raw of options.rows) {
    const parsed = ComtradeDataRowSchema.safeParse(raw);
    if (!parsed.success) continue;

    const { partnerCode, primaryValue } = parsed.data;
    if (primaryValue === null || !Number.isFinite(primaryValue) || primaryValue <= 0) {
      continue;
    }

    const exporterIso3 = options.partnerIso3ByCode.get(partnerCode);
    if (
      !exporterIso3 ||
      exporterIso3 === options.importerIso3 ||
      !options.validIso3Set.has(exporterIso3)
    ) {
      continue;
    }

    const existing = byExporter.get(exporterIso3) ?? 0;
    if (primaryValue > existing) {
      byExporter.set(exporterIso3, primaryValue);
    }
  }

  return Array.from(byExporter.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([exporterIso3, valueUsd]) => ({
      sourceIso3: exporterIso3,
      targetIso3: options.importerIso3,
      domain: options.commodity.domain,
      relationshipType: options.commodity.relationshipType,
      directionality: "directed",
      metricValue: Number(valueUsd.toFixed(2)),
      metricUnit: "USD",
      periodYear: options.periodYear,
      epistemicStatus: "verified_fact",
      isSimulated: false,
      originalUrl: options.sourceQueryUrl,
    }));
}

export async function fetchComtradeBilateralFlows(options: {
  reporterIso3s?: string[];
  commodities?: StrategicCommoditySpec[];
  periodYear?: number;
  topPartners?: number;
  validIso3Set: Set<string>;
  timeoutMs?: number;
}): Promise<NormalizedTradeRelationship[]> {
  const reporters = options.reporterIso3s ?? DEFAULT_COMTRADE_REPORTERS;
  const commodities = options.commodities ?? STRATEGIC_COMMODITIES;
  const periodYear = options.periodYear ?? 2023;
  const timeoutMs = options.timeoutMs ?? 15000;

  const { reporterCodeByIso3, partnerIso3ByCode } =
    await fetchComtradeCodeMaps(timeoutMs);

  const reporterPairs: Array<{ iso3: string; code: number }> = [];
  const iso3ByReporterCode = new Map<number, string>();
  for (const iso3 of reporters) {
    const code = reporterCodeByIso3.get(iso3);
    if (code && options.validIso3Set.has(iso3)) {
      reporterPairs.push({ iso3, code });
      iso3ByReporterCode.set(code, iso3);
    }
  }

  if (reporterPairs.length === 0) return [];

  const reporterCodeList = reporterPairs.map((p) => p.code).join(",");
  const allFlows: NormalizedTradeRelationship[] = [];

  for (let i = 0; i < commodities.length; i += 1) {
    const commodity = commodities[i];
    const apiUrl = `https://comtradeapi.un.org/public/v1/preview/C/A/HS?reporterCode=${reporterCodeList}&period=${periodYear}&cmdCode=${commodity.hsCode}&flowCode=M&partner2Code=0&customsCode=C00&motCode=0`;

    let rows: unknown[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const res = await fetch(apiUrl, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429) {
        const retryHeader = Number.parseInt(res.headers.get("retry-after") ?? "3", 10);
        const waitMs = (Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 3) * 1000;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      if (res.ok) {
        const json = (await res.json()) as { data?: unknown[] };
        rows = json.data ?? [];
      }
      break;
    }

    const byReporterCode = new Map<number, unknown[]>();
    for (const raw of rows) {
      const parsed = ComtradeDataRowSchema.safeParse(raw);
      if (!parsed.success || parsed.data.reporterCode === undefined) continue;
      const list = byReporterCode.get(parsed.data.reporterCode) ?? [];
      list.push(raw);
      byReporterCode.set(parsed.data.reporterCode, list);
    }

    for (const [repCode, repRows] of byReporterCode.entries()) {
      const importerIso3 = iso3ByReporterCode.get(repCode);
      if (!importerIso3) continue;
      const citationUrl = `https://comtradeplus.un.org/TradeFlow?Frequency=A&Flows=M&CommodityCodes=${commodity.hsCode}&Partners=all&Reporters=${repCode}&period=${periodYear}`;
      const normalized = normalizeComtradeImportRows({
        rows: repRows,
        importerIso3,
        commodity,
        periodYear,
        partnerIso3ByCode,
        validIso3Set: options.validIso3Set,
        sourceQueryUrl: citationUrl,
        topPartners: options.topPartners ?? 10,
      });
      allFlows.push(...normalized);
    }

    if (i < commodities.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 1800));
    }
  }

  return allFlows;
}
