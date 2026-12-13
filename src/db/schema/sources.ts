import {
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { reliabilityTierEnum } from "./enums";

export const sources = pgTable(
  "sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    organization: text("organization").notNull(),
    baseUrl: text("base_url").notNull(),
    licenseType: text("license_type").notNull(),
    attributionText: text("attribution_text").notNull(),
    reliabilityTier: reliabilityTierEnum("reliability_tier").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("sources_name_idx").on(table.name)]
);
