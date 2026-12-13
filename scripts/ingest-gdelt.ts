import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { runGdeltIngestion } from "../src/lib/ingestion/ingest-gdelt.ts";

function loadLocalEnv() {
  const envLocalPath = resolve(process.cwd(), ".env.local");
  if (existsSync(envLocalPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envLocalPath);
  }
}

function parseCliArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

async function main() {
  loadLocalEnv();
  const args = parseCliArgs(process.argv.slice(2));

  const maxRecords =
    typeof args.limit === "string" ? Number.parseInt(args.limit, 10) : 15;

  const summary = await runGdeltIngestion({
    query: typeof args.query === "string" ? args.query : undefined,
    timespan: typeof args.timespan === "string" ? args.timespan : "24h",
    sourceLang: typeof args.lang === "string" ? args.lang : undefined,
    maxRecords: Number.isFinite(maxRecords) ? maxRecords : 15,
    seedOnly: Boolean(args["seed-only"]),
  });

  console.log("\n=== KOSMOS GDELT Ingestion Summary ===");
  console.log(JSON.stringify(summary, null, 2));

  if (summary.failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(
    "[kosmos:ingest] Fatal error:",
    err instanceof Error ? err.message : err
  );
  process.exitCode = 1;
});
