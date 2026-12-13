import { z } from "zod";

export interface NormalizedIndicatorRecord {
  countryIso3: string;
  indicatorCode: string;
  indicatorName: string;
  metricValue: number;
  metricUnit: string;
  periodYear: number;
  originalUrl: string;
}

export interface WorldBankIndicatorSpec {
  code: string;
  name: string;
  unit: string;
}

export const WORLD_BANK_INDICATORS: WorldBankIndicatorSpec[] = [
  {
    code: "NE.TRD.GNFS.ZS",
    name: "Trade (% of GDP)",
    unit: "percent_gdp",
  },
  {
    code: "EG.IMP.CONS.ZS",
    name: "Net Energy Imports (% of energy use)",
    unit: "percent_energy_use",
  },
  {
    code: "NY.GDP.MKTP.CD",
    name: "GDP (current US$)",
    unit: "USD",
  },
];

const WorldBankRowSchema = z.object({
  countryiso3code: z.string().trim().optional(),
  date: z.string().trim(),
  value: z.number().nullable(),
});

export function parseWorldBankIndicatorPayload(
  payload: unknown,
  spec: WorldBankIndicatorSpec,
  validIso3Set: Set<string>
): NormalizedIndicatorRecord[] {
  if (!Array.isArray(payload) || !Array.isArray(payload[1])) {
    return [];
  }

  const results: NormalizedIndicatorRecord[] = [];
  const seen = new Set<string>();

  for (const item of payload[1] as unknown[]) {
    const parsed = WorldBankRowSchema.safeParse(item);
    if (!parsed.success) continue;
    const { countryiso3code, date, value } = parsed.data;
    if (value === null || !Number.isFinite(value)) continue;

    const iso3 = (countryiso3code ?? "").toUpperCase();
    if (iso3.length !== 3 || !validIso3Set.has(iso3) || seen.has(iso3)) {
      continue;
    }

    const periodYear = Number.parseInt(date, 10);
    if (!Number.isFinite(periodYear) || periodYear < 1960 || periodYear > 2100) {
      continue;
    }

    seen.add(iso3);
    results.push({
      countryIso3: iso3,
      indicatorCode: spec.code,
      indicatorName: spec.name,
      metricValue: Number(value.toFixed(4)),
      metricUnit: spec.unit,
      periodYear,
      originalUrl: `https://data.worldbank.org/indicator/${spec.code}?locations=${iso3}`,
    });
  }

  return results;
}

export async function fetchWorldBankIndicators(
  validIso3Set: Set<string>,
  timeoutMs = 15000
): Promise<NormalizedIndicatorRecord[]> {
  const allRows: NormalizedIndicatorRecord[] = [];

  for (const spec of WORLD_BANK_INDICATORS) {
    const url = `https://api.worldbank.org/v2/country/all/indicator/${spec.code}?format=json&mrnev=1&per_page=300`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(
        `World Bank API failed for ${spec.code}: HTTP ${res.status}`
      );
    }
    const json: unknown = await res.json();
    allRows.push(...parseWorldBankIndicatorPayload(json, spec, validIso3Set));
  }

  return allRows;
}
