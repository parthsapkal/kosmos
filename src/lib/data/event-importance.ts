import type { EpistemicStatus, EventCategory } from "../../types/kosmos.ts";

export type ImportanceTier = "high" | "elevated" | "standard";

export interface ImportanceTierMeta {
  id: ImportanceTier;
  label: string;
  minScore: number;
  summary: string;
  badgeClass: string;
  dotColor: string;
}

export const IMPORTANCE_TIERS: ImportanceTierMeta[] = [
  {
    id: "high",
    label: "High impact",
    minScore: 70,
    summary:
      "Armed escalations, official hazard alerts, major summits, sanctions, or multi-state shocks.",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-800",
    dotColor: "#F87171",
  },
  {
    id: "elevated",
    label: "Elevated",
    minScore: 45,
    summary:
      "Regional diplomatic initiatives, bilateral trade/energy shifts, or corroborated developments.",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    dotColor: "#D4A359",
  },
  {
    id: "standard",
    label: "Baseline",
    minScore: 0,
    summary:
      "Routine governance updates or single-source reports requiring further corroboration.",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
    dotColor: "#94A3B8",
  },
];

const CATEGORY_IMPACT_WEIGHT: Record<EventCategory, number> = {
  conflict: 32,
  disaster: 30,
  security: 25,
  humanitarian: 25,
  energy_resource: 24,
  economy_trade: 21,
  election: 20,
  diplomacy: 17,
  governance: 11,
};

const EPISTEMIC_RELIABILITY_WEIGHT: Record<EpistemicStatus, number> = {
  verified_fact: 24,
  corroborated_report: 19,
  analysis: 14,
  unverified_report: 9,
};

const HIGH_SIGNAL_PATTERN =
  /\b(airstrike|airstrikes|missile|missiles|bombardment|ceasefire|nuclear|war|invasion|sanction|sanctions|treaty|summit|chokepoint|strait of hormuz|red alert|orange alert|casualties|killed|military strike|troops|tariff|tariffs|coup|earthquake|tsunami|crisis)\b/i;

const MEDIUM_SIGNAL_PATTERN =
  /\b(bilateral|border|pipeline|opec|election|parliament|protest|diplomatic|refugees|displaced|defence|defense|maritime|trade deal)\b/i;

export interface ImportanceComputeInput {
  category: EventCategory;
  epistemicStatus: EpistemicStatus;
  title: string;
  summary?: string | null;
  countryCount: number;
  locationPrecision?: string | null;
}

/**
 * Computes a transparent, rule-based 10-99 importance index from observable
 * metadata (category impact, source verification tier, multi-country scope,
 * spatial precision, and crisis/treaty signals) without fabricating scores.
 */
export function computeEventImportanceScore(
  input: ImportanceComputeInput
): number {
  let score =
    (CATEGORY_IMPACT_WEIGHT[input.category] ?? 12) +
    (EPISTEMIC_RELIABILITY_WEIGHT[input.epistemicStatus] ?? 9);

  if (input.countryCount >= 2) {
    score += 14;
  } else if (input.countryCount === 1) {
    score += 4;
  }

  if (input.locationPrecision === "exact" || input.locationPrecision === "city") {
    score += 6;
  } else if (input.locationPrecision === "region") {
    score += 4;
  } else if (input.locationPrecision === "country") {
    score += 2;
  }

  const text = `${input.title} ${(input.summary ?? "").slice(0, 200)}`;
  const magMatch = /\bM\s*([5-9](?:\.\d+)?)\b/.exec(input.title);
  const mag = magMatch ? Number.parseFloat(magMatch[1]) : 0;

  if (mag >= 6.0 || HIGH_SIGNAL_PATTERN.test(text)) {
    score += 15;
  } else if (mag >= 5.0 || MEDIUM_SIGNAL_PATTERN.test(text)) {
    score += 7;
  }

  return Math.max(10, Math.min(99, Math.round(score)));
}

export function getImportanceTier(score: number): ImportanceTier {
  if (score >= 70) return "high";
  if (score >= 45) return "elevated";
  return "standard";
}

export function getImportanceMeta(score: number): ImportanceTierMeta {
  const tier = getImportanceTier(score);
  return (
    IMPORTANCE_TIERS.find((t) => t.id === tier) ??
    IMPORTANCE_TIERS[IMPORTANCE_TIERS.length - 1]
  );
}
