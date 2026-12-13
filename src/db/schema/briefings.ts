import {
  boolean,
  char,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { countries } from "./countries";
import { briefingStatusEnum } from "./enums";
import { events } from "./events";
import { sources } from "./sources";

export interface BriefingFactItem {
  statement: string;
  sourceName: string;
  sourceUrl: string;
  date: string;
}

export interface BriefingAnalysisSection {
  heading: string;
  body: string;
  perspective: "historical_context" | "actors_motivations" | "consequences";
}

export const briefings = pgTable("briefings", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull(),
  status: briefingStatusEnum("status").default("draft").notNull(),
  verifiedFacts: jsonb("verified_facts")
    .$type<BriefingFactItem[]>()
    .notNull(),
  analysisSections: jsonb("analysis_sections")
    .$type<BriefingAnalysisSection[]>()
    .notNull(),
  readingTimeMinutes: integer("reading_time_minutes").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  isSimulated: boolean("is_simulated").default(false).notNull(),
});

export const briefingCountries = pgTable(
  "briefing_countries",
  {
    briefingId: uuid("briefing_id")
      .notNull()
      .references(() => briefings.id, { onDelete: "cascade" }),
    countryIso3: char("country_iso3", { length: 3 })
      .notNull()
      .references(() => countries.iso3, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.briefingId, table.countryIso3] })]
);

export const briefingEvents = pgTable(
  "briefing_events",
  {
    briefingId: uuid("briefing_id")
      .notNull()
      .references(() => briefings.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.briefingId, table.eventId] })]
);

export const briefingSources = pgTable(
  "briefing_sources",
  {
    briefingId: uuid("briefing_id")
      .notNull()
      .references(() => briefings.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    citationUrl: text("citation_url").notNull(),
    citationNote: text("citation_note"),
  },
  (table) => [primaryKey({ columns: [table.briefingId, table.sourceId] })]
);
