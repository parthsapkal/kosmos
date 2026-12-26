export type EpistemicStatus =
  | "verified_fact"
  | "corroborated_report"
  | "unverified_report"
  | "analysis";

export type EventCategory =
  | "conflict"
  | "diplomacy"
  | "election"
  | "economy_trade"
  | "energy_resource"
  | "security"
  | "governance"
  | "disaster"
  | "humanitarian";

export type RelationshipDomain =
  | "alliance"
  | "diplomatic"
  | "trade"
  | "energy"
  | "critical_mineral"
  | "sanction"
  | "treaty";

export type ModuleSlug =
  | "geopulse"
  | "dependencies"
  | "explained"
  | "powermap"
  | "tracker";

export interface CoreModuleSpec {
  id: ModuleSlug;
  index: string;
  name: string;
  href: string;
  tagline: string;
  summary: string;
  primaryQuestion: string;
  phaseStatus: "Phase 2" | "Phase 3" | "Phase 4" | "Phase 5";
  dataSignals: string[];
}

export interface PreviewSignalMarker {
  id: string;
  title: string;
  region: string;
  coordinates: [number, number]; // [lng, lat]
  category: EventCategory;
  epistemicStatus: EpistemicStatus;
  isSimulated: true;
  note: string;
  linkedModule: ModuleSlug;
  sourceLabel: string;
}

export interface ConnectDotsStep {
  step: string;
  moduleName: string;
  moduleHref: string;
  epistemicStatus: EpistemicStatus;
  headline: string;
  detail: string;
  citationLabel: string;
}

export interface PublicDataSourceSpec {
  name: string;
  organization: string;
  license: string;
  domain: string;
  url: string;
  modules: string[];
}
