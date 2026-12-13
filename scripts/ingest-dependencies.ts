import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { runDependenciesIngestion } from "../src/lib/ingestion/ingest-dependencies.ts";

function loadLocalEnv() {
  const envLocalPath = resolve(process.cwd(), ".env.local");
  if (existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }
}

async function main() {
  loadLocalEnv();
  const summary = await runDependenciesIngestion({
    periodYear: 2023,
    topPartners: 10,
  });

  console.log("\n=== KOSMOS World Dependencies Ingestion Summary ===");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(
    "[kosmos:ingest:dependencies] Fatal error:",
    err instanceof Error ? err.message : err
  );
  process.exitCode = 1;
});
