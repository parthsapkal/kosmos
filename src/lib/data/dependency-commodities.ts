import type { RelationshipDomain } from "../../types/kosmos.ts";

export interface StrategicCommoditySpec {
  hsCode: string;
  label: string;
  shortLabel: string;
  domain: RelationshipDomain;
  relationshipType: string;
  description: string;
}

export const STRATEGIC_COMMODITIES: StrategicCommoditySpec[] = [
  {
    hsCode: "2709",
    label: "Crude Petroleum Oils",
    shortLabel: "Crude Oil",
    domain: "energy",
    relationshipType: "HS 2709 · Crude Petroleum",
    description:
      "Bilateral crude oil flows (HS 2709), measuring import reliance and supplier concentration.",
  },
  {
    hsCode: "2711",
    label: "Natural Gas & LNG",
    shortLabel: "Natural Gas / LNG",
    domain: "energy",
    relationshipType: "HS 2711 · Petroleum Gases & LNG",
    description:
      "Pipeline gas and liquefied natural gas trade (HS 2711) shaping industrial & power security.",
  },
  {
    hsCode: "8542",
    label: "Semiconductors & Integrated Circuits",
    shortLabel: "Semiconductors",
    domain: "trade",
    relationshipType: "HS 8542 · Electronic Integrated Circuits",
    description:
      "Bilateral trade in electronic integrated circuits (HS 8542) across global electronics hubs.",
  },
  {
    hsCode: "1001",
    label: "Wheat & Meslin",
    shortLabel: "Wheat / Grain",
    domain: "trade",
    relationshipType: "HS 1001 · Wheat & Meslin",
    description:
      "Staple grain supply corridors (HS 1001) critical to regional food security.",
  },
  {
    hsCode: "2603",
    label: "Copper Ores & Concentrates",
    shortLabel: "Copper / Minerals",
    domain: "critical_mineral",
    relationshipType: "HS 2603 · Copper Ores & Concentrates",
    description:
      "Critical electrification mineral flows (HS 2603) linking mining producers to industrial refiners.",
  },
];

export function getCommodityByHsCode(
  hsCode: string
): StrategicCommoditySpec | undefined {
  return STRATEGIC_COMMODITIES.find((c) => c.hsCode === hsCode);
}

export interface MaritimeChokepointRef {
  id: string;
  name: string;
  coordinates: [number, number]; // [lng, lat]
  corridor: string;
  significance: string;
  sourceLabel: string;
  sourceUrl: string;
}

export const MARITIME_CHOKEPOINTS: MaritimeChokepointRef[] = [
  {
    id: "hormuz",
    name: "Strait of Hormuz",
    coordinates: [56.25, 26.56],
    corridor: "Persian Gulf ↔ Gulf of Oman",
    significance:
      "Primary maritime outlet for Persian Gulf crude oil and Qatari LNG exports.",
    sourceLabel: "U.S. EIA Maritime Chokepoints",
    sourceUrl: "https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints",
  },
  {
    id: "suez",
    name: "Suez Canal",
    coordinates: [32.34, 30.58],
    corridor: "Red Sea ↔ Mediterranean Sea",
    significance:
      "Shortest maritime link between Europe and Asia for containerized trade, grain, and hydrocarbons.",
    sourceLabel: "U.S. EIA Maritime Chokepoints",
    sourceUrl: "https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints",
  },
  {
    id: "bab-el-mandeb",
    name: "Bab el-Mandeb Strait",
    coordinates: [43.33, 12.58],
    corridor: "Red Sea ↔ Gulf of Aden",
    significance:
      "Southern maritime bottleneck governing Red Sea and Suez Canal transit security.",
    sourceLabel: "U.S. EIA Maritime Chokepoints",
    sourceUrl: "https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints",
  },
  {
    id: "malacca",
    name: "Strait of Malacca",
    coordinates: [101.2, 2.5],
    corridor: "Indian Ocean ↔ South China Sea",
    significance:
      "Key East Asian import artery for Middle Eastern crude oil, LNG, and manufactured goods.",
    sourceLabel: "U.S. EIA Maritime Chokepoints",
    sourceUrl: "https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints",
  },
  {
    id: "panama",
    name: "Panama Canal",
    coordinates: [-79.92, 9.08],
    corridor: "Atlantic ↔ Pacific Ocean",
    significance:
      "Interoceanic corridor linking Americas energy, LNG, grain, and container shipping.",
    sourceLabel: "U.S. EIA Maritime Chokepoints",
    sourceUrl: "https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints",
  },
  {
    id: "turkish-straits",
    name: "Turkish Straits (Bosporus)",
    coordinates: [29.06, 41.12],
    corridor: "Black Sea ↔ Mediterranean Sea",
    significance:
      "Primary maritime exit for Black Sea grain exports and regional crude oil shipments.",
    sourceLabel: "U.S. EIA Maritime Chokepoints",
    sourceUrl: "https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints",
  },
];
