import {
  boolean,
  char,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { countries } from "./countries";
import {
  epistemicStatusEnum,
  relationshipDirectionalityEnum,
  relationshipDomainEnum,
} from "./enums";
import { sources } from "./sources";

export const countryRelationships = pgTable(
  "country_relationships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceIso3: char("source_iso3", { length: 3 })
      .notNull()
      .references(() => countries.iso3, { onDelete: "cascade" }),
    targetIso3: char("target_iso3", { length: 3 })
      .notNull()
      .references(() => countries.iso3, { onDelete: "cascade" }),
    domain: relationshipDomainEnum("domain").notNull(),
    relationshipType: text("relationship_type").notNull(),
    directionality: relationshipDirectionalityEnum("directionality").notNull(),
    metricValue: numeric("metric_value", { precision: 18, scale: 4 }),
    metricUnit: text("metric_unit"),
    periodYear: integer("period_year"),
    epistemicStatus: epistemicStatusEnum("epistemic_status").notNull(),
    isSimulated: boolean("is_simulated").default(false).notNull(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    originalUrl: text("original_url").notNull(),
    retrievedAt: timestamp("retrieved_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("country_relationships_idempotent_idx").on(
      table.sourceIso3,
      table.targetIso3,
      table.domain,
      table.relationshipType,
      table.periodYear
    ),
  ]
);

export const countryIndicators = pgTable(
  "country_indicators",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    countryIso3: char("country_iso3", { length: 3 })
      .notNull()
      .references(() => countries.iso3, { onDelete: "cascade" }),
    indicatorCode: text("indicator_code").notNull(),
    indicatorName: text("indicator_name").notNull(),
    metricValue: numeric("metric_value", { precision: 18, scale: 4 }).notNull(),
    metricUnit: text("metric_unit").notNull(),
    periodYear: integer("period_year").notNull(),
    epistemicStatus: epistemicStatusEnum("epistemic_status").notNull(),
    isSimulated: boolean("is_simulated").default(false).notNull(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    originalUrl: text("original_url").notNull(),
    retrievedAt: timestamp("retrieved_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("country_indicators_unique_idx").on(
      table.countryIso3,
      table.indicatorCode,
      table.periodYear
    ),
    index("country_indicators_source_id_idx").on(table.sourceId),
  ]
);
