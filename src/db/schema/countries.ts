import {
  char,
  customType,
  doublePrecision,
  jsonb,
  pgTable,
  text,
} from "drizzle-orm/pg-core";

/**
 * PostGIS geometry column type (requires `CREATE EXTENSION IF NOT EXISTS postgis`).
 */
export const postgisGeometry = customType<{ data: string }>({
  dataType() {
    return "geometry(Geometry, 4326)";
  },
});

export const countries = pgTable("countries", {
  iso3: char("iso3", { length: 3 }).primaryKey(),
  iso2: char("iso2", { length: 2 }).notNull(),
  name: text("name").notNull(),
  officialName: text("official_name").notNull(),
  region: text("region").notNull(),
  subregion: text("subregion"),
  capital: text("capital"),
  centroidLat: doublePrecision("centroid_lat").notNull(),
  centroidLng: doublePrecision("centroid_lng").notNull(),
  geom: postgisGeometry("geom"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
});
