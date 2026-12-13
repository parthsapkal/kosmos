import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { countries, postgisGeometry } from "./countries";
import {
  epistemicStatusEnum,
  eventCategoryEnum,
  eventCountryRoleEnum,
  locationPrecisionEnum,
} from "./enums";
import { sources } from "./sources";

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    category: eventCategoryEnum("category").notNull(),
    severityLevel: integer("severity_level"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    locationName: text("location_name"),
    locationPrecision: locationPrecisionEnum("location_precision"),
    geom: postgisGeometry("geom"),
    epistemicStatus: epistemicStatusEnum("epistemic_status").notNull(),
    isSimulated: boolean("is_simulated").default(false).notNull(),
    externalId: text("external_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("events_external_id_idx")
      .on(table.externalId)
      .where(sql`${table.externalId} IS NOT NULL`),
  ]
);

export const eventCountries = pgTable(
  "event_countries",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    countryIso3: char("country_iso3", { length: 3 })
      .notNull()
      .references(() => countries.iso3, { onDelete: "cascade" }),
    role: eventCountryRoleEnum("role").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.eventId, table.countryIso3, table.role],
    }),
  ]
);

export const eventSources = pgTable(
  "event_sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    originalUrl: text("original_url").notNull(),
    originalTitle: text("original_title"),
    publisherDomain: text("publisher_domain"),
    language: text("language"),
    author: text("author"),
    externalItemId: text("external_item_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    sourcePublishedAt: timestamp("source_published_at", {
      withTimezone: true,
    }).notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("event_sources_source_external_idx").on(
      table.sourceId,
      table.externalItemId
    ),
  ]
);
