import type { NormalizedIndicatorRecord } from "./world-bank.ts";

const OWID_PRIMARY_ENERGY_CSV_URL =
  "https://ourworldindata.org/grapher/primary-energy-cons.csv?v=1&csvType=full&useColumnShortNames=true";

export function parseOwidPrimaryEnergyCsv(
  csvText: string,
  validIso3Set: Set<string>
): NormalizedIndicatorRecord[] {
  const lines = csvText.split(/\r?\n/);
  if (lines.length < 2) return [];

  const header = lines[0].split(",").map((h) => h.trim());
  const codeIdx = header.indexOf("code");
  const yearIdx = header.indexOf("year");
  const valIdx = header.findIndex((h) => h.includes("energy"));

  if (codeIdx === -1 || yearIdx === -1 || valIdx === -1) {
    return [];
  }

  // Keep only the latest non-empty year per ISO3 country
  const latestByIso3 = new Map<string, NormalizedIndicatorRecord>();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cols = line.split(",");
    const iso3 = (cols[codeIdx] ?? "").trim().toUpperCase();
    if (iso3.length !== 3 || !validIso3Set.has(iso3)) continue;

    const year = Number.parseInt((cols[yearIdx] ?? "").trim(), 10);
    const val = Number.parseFloat((cols[valIdx] ?? "").trim());
    if (!Number.isFinite(year) || !Number.isFinite(val) || val < 0) continue;

    const prev = latestByIso3.get(iso3);
    if (!prev || year > prev.periodYear) {
      latestByIso3.set(iso3, {
        countryIso3: iso3,
        indicatorCode: "OWID.PRIMARY_ENERGY_TWH",
        indicatorName: "Primary Energy Consumption (TWh)",
        metricValue: Number(val.toFixed(4)),
        metricUnit: "TWh",
        periodYear: year,
        originalUrl: `https://ourworldindata.org/grapher/primary-energy-cons?country=${iso3}`,
      });
    }
  }

  return Array.from(latestByIso3.values());
}

export async function fetchOwidPrimaryEnergy(
  validIso3Set: Set<string>,
  timeoutMs = 15000
): Promise<NormalizedIndicatorRecord[]> {
  const res = await fetch(OWID_PRIMARY_ENERGY_CSV_URL, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`OWID Energy CSV failed: HTTP ${res.status}`);
  }
  const csv = await res.text();
  return parseOwidPrimaryEnergyCsv(csv, validIso3Set);
}
