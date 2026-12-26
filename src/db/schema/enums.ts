import { pgEnum } from "drizzle-orm/pg-core";

export const reliabilityTierEnum = pgEnum("reliability_tier", [
  "primary_official",
  "multilateral",
  "academic_ngo",
  "news_aggregator",
]);

export const eventCategoryEnum = pgEnum("event_category", [
  "conflict",
  "diplomacy",
  "election",
  "economy_trade",
  "energy_resource",
  "security",
  "governance",
  "disaster",
  "humanitarian",
]);

export const epistemicStatusEnum = pgEnum("epistemic_status", [
  "verified_fact",
  "corroborated_report",
  "unverified_report",
  "analysis",
]);

export const locationPrecisionEnum = pgEnum("location_precision", [
  "exact",
  "city",
  "region",
  "country",
]);

export const eventCountryRoleEnum = pgEnum("event_country_role", [
  "primary_location",
  "actor",
  "affected",
  "mediator",
]);

export const relationshipDomainEnum = pgEnum("relationship_domain", [
  "alliance",
  "diplomatic",
  "trade",
  "energy",
  "critical_mineral",
  "sanction",
  "treaty",
]);

export const relationshipDirectionalityEnum = pgEnum(
  "relationship_directionality",
  ["directed", "bidirectional"]
);

export const briefingStatusEnum = pgEnum("briefing_status", [
  "draft",
  "published",
]);
