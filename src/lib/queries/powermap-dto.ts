import { z } from "zod";
import {
  getBlocsForCountry,
  MULTILATERAL_BLOCS,
  type MultilateralBlocSpec,
} from "../data/powermap-blocs.ts";
import type { EpistemicStatus, RelationshipDomain } from "../../types/kosmos.ts";
import type {
  CountryIndicatorDto,
  CountryNodeDto,
} from "./dependencies-dto.ts";

export const POWERMAP_VALID_DOMAINS = [
  "alliance",
  "treaty",
  "diplomatic",
  "sanction",
] as const;

export type PowerMapDomain = (typeof POWERMAP_VALID_DOMAINS)[number];

export const VALID_BLOC_IDS = MULTILATERAL_BLOCS.map((b) => b.id);

export const PowerMapQueryParamsSchema = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "country must be a 3-letter ISO3 code")
    .default("USA"),
  domain: z
    .enum(["all", "alliance", "treaty", "diplomatic", "sanction"])
    .default("all"),
  bloc: z
    .string()
    .trim()
    .refine(
      (val) => val === "all" || VALID_BLOC_IDS.includes(val),
      "Unsupported multilateral bloc identifier"
    )
    .default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type PowerMapQueryParams = z.infer<typeof PowerMapQueryParamsSchema>;

export interface PowerMapRelationDto {
  id: string;
  sourceIso3: string;
  sourceName: string;
  sourceLat: number | null;
  sourceLng: number | null;
  targetIso3: string;
  targetName: string;
  targetLat: number | null;
  targetLng: number | null;
  partnerIso3: string;
  partnerName: string;
  partnerRegion: string;
  domain: PowerMapDomain;
  relationshipType: string;
  directionality: "directed" | "bidirectional";
  sinceYear: number | null;
  epistemicStatus: EpistemicStatus;
  isSimulated: boolean;
  sourceNameAttribution: string;
  sourceOrganization: string;
  sourceLicense: string | null;
  originalUrl: string | null;
}

export interface PowerMapQueryResult {
  focusCountry: CountryNodeDto | null;
  availableCountries: Array<{ iso3: string; name: string }>;
  activeBloc: MultilateralBlocSpec | null;
  focusBlocs: MultilateralBlocSpec[];
  allBlocs: MultilateralBlocSpec[];
  domainCounts: Record<PowerMapDomain, number>;
  relations: PowerMapRelationDto[];
  structuralCapacity: CountryIndicatorDto[];
  supabaseConfigured: boolean;
}

export function summarizePowerMapDomains(
  relations: Array<{ domain: RelationshipDomain }>
): Record<PowerMapDomain, number> {
  const counts: Record<PowerMapDomain, number> = {
    alliance: 0,
    treaty: 0,
    diplomatic: 0,
    sanction: 0,
  };

  for (const rel of relations) {
    if (
      rel.domain === "alliance" ||
      rel.domain === "treaty" ||
      rel.domain === "diplomatic" ||
      rel.domain === "sanction"
    ) {
      counts[rel.domain] += 1;
    }
  }

  return counts;
}

export function resolveCountryBlocs(iso3: string): MultilateralBlocSpec[] {
  return getBlocsForCountry(iso3);
}
