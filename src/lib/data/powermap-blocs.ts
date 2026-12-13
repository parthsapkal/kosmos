import type { PowerMapDomain } from "../queries/powermap-dto.ts";

export interface MultilateralBlocSpec {
  id: string;
  name: string;
  shortLabel: string;
  foundedYear: number;
  category: "Security Alliance" | "Economic & Political Union" | "Multilateral Grouping";
  summary: string;
  charterLabel: string;
  charterUrl: string;
  memberIso3s: string[];
}

/**
 * Multilateral alliances, unions, and groupings mapped to ISO3 sovereign codes
 * present in the Natural Earth 110m countries geometry.
 */
export const MULTILATERAL_BLOCS: MultilateralBlocSpec[] = [
  {
    id: "nato",
    name: "North Atlantic Treaty Organization (NATO)",
    shortLabel: "NATO",
    foundedYear: 1949,
    category: "Security Alliance",
    summary:
      "Collective defense treaty organization established under the 1949 Washington Treaty (Article 5 mutual defense commitment).",
    charterLabel: "NATO Member Countries",
    charterUrl: "https://www.nato.int/cps/en/natohq/topics_52044.htm",
    memberIso3s: [
      "USA", "CAN", "GBR", "FRA", "DEU", "ITA", "ESP", "POL", "NLD", "BEL",
      "PRT", "GRC", "TUR", "NOR", "DNK", "CZE", "HUN", "ROU", "BGR", "SVK",
      "SVN", "HRV", "LTU", "LVA", "EST", "FIN", "SWE", "ALB", "MKD", "MNE", "ISL",
    ],
  },
  {
    id: "eu",
    name: "European Union (EU)",
    shortLabel: "EU",
    foundedYear: 1993,
    category: "Economic & Political Union",
    summary:
      "Supranational political and single-market union of European states governed by the Maastricht and Lisbon Treaties.",
    charterLabel: "EU Member States",
    charterUrl: "https://european-union.europa.eu/principles-countries-history/eu-countries_en",
    memberIso3s: [
      "AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA",
      "DEU", "GRC", "HUN", "IRL", "ITA", "LVA", "LTU", "LUX", "NLD", "POL",
      "PRT", "ROU", "SVK", "SVN", "ESP", "SWE",
    ],
  },
  {
    id: "brics",
    name: "BRICS+",
    shortLabel: "BRICS+",
    foundedYear: 2009,
    category: "Multilateral Grouping",
    summary:
      "Intergovernmental grouping of major emerging economies expanding cooperation on development finance, energy, and trade settlement.",
    charterLabel: "BRICS Information Portal",
    charterUrl: "https://infobrics.org/",
    memberIso3s: ["BRA", "RUS", "IND", "CHN", "ZAF", "EGY", "ETH", "IRN", "ARE", "IDN"],
  },
  {
    id: "asean",
    name: "Association of Southeast Asian Nations (ASEAN)",
    shortLabel: "ASEAN",
    foundedYear: 1967,
    category: "Multilateral Grouping",
    summary:
      "Regional intergovernmental organization promoting economic integration, maritime stability, and diplomatic dialogue across Southeast Asia.",
    charterLabel: "ASEAN Member States",
    charterUrl: "https://asean.org/member-states/",
    memberIso3s: ["BRN", "KHM", "IDN", "LAO", "MYS", "MMR", "PHL", "THA", "VNM"],
  },
  {
    id: "quad",
    name: "Quadrilateral Security Dialogue (Quad)",
    shortLabel: "Quad",
    foundedYear: 2007,
    category: "Multilateral Grouping",
    summary:
      "Strategic diplomatic partnership among Australia, India, Japan, and the United States focused on a free and open Indo-Pacific.",
    charterLabel: "U.S. State Dept. Quad",
    charterUrl: "https://www.state.gov/the-quad/",
    memberIso3s: ["AUS", "IND", "JPN", "USA"],
  },
  {
    id: "g7",
    name: "Group of Seven (G7)",
    shortLabel: "G7",
    foundedYear: 1975,
    category: "Multilateral Grouping",
    summary:
      "Intergovernmental forum of major industrialized democracies coordinating macroeconomic policy, sanctions regimes, and energy security.",
    charterLabel: "G7 Information",
    charterUrl: "https://www.consilium.europa.eu/en/policies/g7/",
    memberIso3s: ["CAN", "FRA", "DEU", "ITA", "JPN", "GBR", "USA"],
  },
  {
    id: "unsc-p5",
    name: "UN Security Council Permanent Five (P5)",
    shortLabel: "UNSC P5",
    foundedYear: 1945,
    category: "Multilateral Grouping",
    summary:
      "The five permanent veto-holding members established by Chapter V, Article 23 of the 1945 United Nations Charter.",
    charterLabel: "UN Security Council Members",
    charterUrl: "https://main.un.org/securitycouncil/en/content/current-members",
    memberIso3s: ["CHN", "FRA", "RUS", "GBR", "USA"],
  },
];

export const POWERMAP_DOMAINS: Array<{
  id: PowerMapDomain;
  label: string;
  color: string;
  description: string;
}> = [
  {
    id: "alliance",
    label: "Defense Alliance",
    color: "#34D399",
    description: "Formal mutual defense treaties and collective security commitments.",
  },
  {
    id: "treaty",
    label: "Strategic / Trade Pact",
    color: "#38BDF8",
    description: "Major bilateral security partnerships, free trade pacts, and institutional accords.",
  },
  {
    id: "diplomatic",
    label: "Diplomatic Grouping",
    color: "#D4A359",
    description: "Structured strategic dialogues, BRICS+/Quad alignments, and bilateral compacts.",
  },
  {
    id: "sanction",
    label: "Sanctions / Restrictions",
    color: "#FB7185",
    description: "Documented multilateral or coordinated restrictive regimes and export controls.",
  },
];

export function getBlocsForCountry(iso3: string): MultilateralBlocSpec[] {
  const code = iso3.toUpperCase();
  return MULTILATERAL_BLOCS.filter((b) => b.memberIso3s.includes(code));
}

export function getBlocById(id: string): MultilateralBlocSpec | undefined {
  return MULTILATERAL_BLOCS.find((b) => b.id === id);
}
