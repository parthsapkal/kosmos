import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { runLiveFeedsIngestion } from "../src/lib/ingestion/ingest-live-feeds.ts";

function loadLocalEnv() {
  const envLocalPath = resolve(process.cwd(), ".env.local");
  if (existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }
}

async function main() {
  loadLocalEnv();
  const summary = await runLiveFeedsIngestion({
    gdeltLimit: 25,
    unNewsLimit: 15,
  });
  console.log("\n=== KOSMOS Live Feeds Ingestion Summary ===");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(
    "[kosmos:ingest:live] Fatal error:",
    err instanceof Error ? err.message : err
  );
  process.exitCode = 1;
});
