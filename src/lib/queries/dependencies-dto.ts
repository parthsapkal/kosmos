import { z } from "zod";
import {
  getCommodityByHsCode,
  STRATEGIC_COMMODITIES,
} from "../data/dependency-commodities.ts";
import type { EpistemicStatus, RelationshipDomain } from "../../types/kosmos.ts";

export const VALID_HS_CODES = STRATEGIC_COMMODITIES.map((c) => c.hsCode);

export const DependencyQueryParamsSchema = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "country must be a 3-letter ISO3 code")
    .default("USA"),
  hsCode: z
    .string()
    .trim()
    .refine(
      (val) => val === "all" || VALID_HS_CODES.includes(val),
      "Unsupported commodity HS code"
    )
    .default("2709"),
  direction: z.enum(["imports", "exports"]).default("imports"),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type DependencyQueryParams = z.infer<typeof DependencyQueryParamsSchema>;

export interface CountryNodeDto {
  iso3: string;
  name: string;
  region: string;
  lat: number | null;
  lng: number | null;
}

export interface DependencyFlowDto {
  id: string;
  sourceIso3: string;
  targetIso3: string;
  partnerIso3: string;
  partnerName: string;
  partnerRegion: string;
  partnerLat: number | null;
  partnerLng: number | null;
  domain: RelationshipDomain;
  relationshipType: string;
  metricValue: number;
  metricUnit: string;
  sharePct: number;
  periodYear: number | null;
  epistemicStatus: EpistemicStatus;
  isSimulated: boolean;
  sourceName: string;
  sourceOrganization: string;
  sourceLicense: string | null;
  originalUrl: string | null;
}

export interface CountryIndicatorDto {
  indicatorCode: string;
  indicatorName: string;
  metricValue: number;
  metricUnit: string;
  periodYear: number;
  epistemicStatus: EpistemicStatus;
  isSimulated: boolean;
  sourceName: string;
  sourceOrganization: string;
  sourceLicense: string | null;
  originalUrl: string | null;
}

export interface DependencyConcentrationSummary {
  trackedTotalValue: number;
  partnerCount: number;
  top1PartnerName: string | null;
  top1SharePct: number;
  top3SharePct: number;
}

export interface DependenciesQueryResult {
  focusCountry: CountryNodeDto | null;
  availableCountries: Array<{ iso3: string; name: string }>;
  commodity: {
    hsCode: string;
    label: string;
    shortLabel: string;
    domain: RelationshipDomain | "all";
    relationshipType: string | null;
    description: string;
  };
  direction: "imports" | "exports";
  flows: DependencyFlowDto[];
  concentration: DependencyConcentrationSummary;
  indicators: CountryIndicatorDto[];
  supabaseConfigured: boolean;
}

export interface FlowShareInput {
  metricValue: number;
  partnerName: string;
}

export function computeFlowShares<T extends FlowShareInput>(
  flows: T[]
): {
  items: Array<T & { sharePct: number }>;
  concentration: DependencyConcentrationSummary;
} {
  const sorted = [...flows].sort((a, b) => b.metricValue - a.metricValue);
  const total = sorted.reduce(
    (sum, item) => sum + (Number.isFinite(item.metricValue) && item.metricValue > 0 ? item.metricValue : 0),
    0
  );

  const items = sorted.map((item) => ({
    ...item,
    sharePct:
      total > 0 && item.metricValue > 0
        ? Number(((item.metricValue / total) * 100).toFixed(1))
        : 0,
  }));

  const top1SharePct = items[0]?.sharePct ?? 0;
  const top3Raw = items
    .slice(0, 3)
    .reduce((sum, item) => sum + item.sharePct, 0);

  return {
    items,
    concentration: {
      trackedTotalValue: total,
      partnerCount: items.length,
      top1PartnerName: items[0]?.partnerName ?? null,
      top1SharePct,
      top3SharePct: Number(Math.min(100, top3Raw).toFixed(1)),
    },
  };
}

export function resolveCommodityMetadata(hsCode: string) {
  if (hsCode === "all") {
    return {
      hsCode: "all",
      label: "All Tracked Strategic Commodities",
      shortLabel: "All Strategic Goods",
      domain: "all" as const,
      relationshipType: null,
      description:
        "Combined bilateral merchandise corridors across tracked energy, electronics, grain, and critical mineral codes.",
    };
  }

  const found = getCommodityByHsCode(hsCode);
  if (!found) {
    return {
      hsCode,
      label: hsCode,
      shortLabel: hsCode,
      domain: "trade" as const,
      relationshipType: null,
      description: "Strategic bilateral commodity flow.",
    };
  }

  return {
    hsCode: found.hsCode,
    label: found.label,
    shortLabel: found.shortLabel,
    domain: found.domain,
    relationshipType: found.relationshipType,
    description: found.description,
  };
}
