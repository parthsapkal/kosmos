# KOSMOS Data Ingestion Guide (Phase 2, Task 1)

## Overview

`src/lib/ingestion/` implements the first real geopolitical article discovery pipeline using the **GDELT DOC 2.0 API** (`mode=ArtList`, `format=json`).

### Provenance & Epistemic Rules
- **Reporting vs. Verification:** Every article discovered via GDELT is stored with `epistemic_status = 'unverified_report'` and `is_simulated = false`—never marked as `verified_fact` automatically.
- **No Copyrighted Republication:** KOSMOS stores only metadata (`title`, `original_url`, `publisher_domain`, `language`, `source_published_at`, `fetched_at`, and a non-copyrighted index note). Full article bodies and images are never scraped or stored.
- **Conservative Geography & Countries:** Because GDELT DOC `ArtList` does not provide verified event coordinates, `events.lat`, `events.lng`, `location_name`, and `location_precision` remain `null` until geocoding enrichment. Country links (`event_countries`) are added only when a sovereign name/alias is unambiguously matched in the article title—never inferred from the publisher's `sourcecountry`.
- **Idempotency:** Canonicalized URLs (`canonicalizeArticleUrl`) hash to a deterministic `gdelt-doc:<sha256>` key used in `events.external_id` and `event_sources(source_id, external_item_id)`. Re-ingesting the same article updates `fetched_at` and skips duplicate insertion.

---

## Local Setup

1. Ensure migrations `0000`, `0001`, and `0002` in `src/db/migrations/` are applied to Supabase.
2. Add your server-only Supabase service role (or secret) key to `.env.local` (never commit `.env.local` or prefix it with `NEXT_PUBLIC_`):
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-or-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-or-secret-key
   ```

---

## Running Locally

### Run Tests
Uses Node's built-in test runner (`node --test`) with zero extra dependencies:
```powershell
npm.cmd test
```

### Seed Countries & Register GDELT Source Only
```powershell
npm.cmd run ingest:gdelt -- --seed-only
```

### Fetch & Ingest Recent GDELT Articles
```powershell
npm.cmd run ingest:gdelt -- --limit 15 --timespan 24h
```

Optional CLI flags:
- `--limit <1..50>` — Maximum records per GDELT DOC request (default `15`).
- `--timespan <window>` — Lookback window such as `6h`, `24h`, `3d` (default `24h`).
- `--query "<expr>"` — Custom GDELT query string.
- `--lang <language>` — Optional GDELT `sourcelang` filter (e.g. `english`).
- `--seed-only` — Seeds `countries` and registers `GDELT Project DOC 2.0` in `sources` without calling the GDELT API.

### Security Note
There is intentionally **no unrestricted public HTTP API route** for triggering ingestion. Ingestion runs strictly from server/CLI contexts using `getSupabaseAdminClient()`.
