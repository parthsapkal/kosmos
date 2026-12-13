import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

/**
 * Lazy PostgreSQL + Drizzle client.
 * Returns null if DATABASE_URL is not yet configured so static builds
 * and initial preview mode can run safely before Supabase is connected.
 */
function createDbClient() {
  if (!connectionString) {
    return null;
  }

  const client = postgres(connectionString, {
    prepare: false,
    max: 5,
  });

  return drizzle(client, { schema });
}

export const db = createDbClient();

export function isDatabaseConfigured(): boolean {
  return Boolean(connectionString && db);
}
