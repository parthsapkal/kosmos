# KOSMOS — Project Context & Engineering Handoff

> **Tagline:** *Understand the world. Connect the dots.*
> **Status:** Phase 1 (Foundation & Full-Viewport Map) and Phase 2 (GeoPulse, Global Event Tracker, & Live Ingestion) complete and verified. Next: Phase 3 (`World Dependencies`), Phase 4 (`World Explained`), and Phase 5 (`PowerMap`).

---

## 1. Platform Vision & Core Principles

KOSMOS is an editorial geopolitical intelligence and global exploration platform built around five interconnected modules:

1. **GeoPulse** (`/` & `/geopulse`) — **Built (Phase 2).** Interactive full-viewport global event map with live geolocated markers, 3 map styles, country hover/click intelligence drawers, and filters.
2. **Global Event Tracker** (`/tracker`) — **Built (Phase 2).** Chronological, filterable event ledger with categories, involved countries, UTC timestamps, epistemic tags, and preserved original source links.
3. **World Dependencies** (`/dependencies`) — *Stub (Phase 3).* International trade, energy, critical resources, and supply chains.
4. **World Explained** (`/explained`) — *Stub (Phase 4).* Long-form briefings detailing historical context, involved actors, motivations, and consequences.
5. **PowerMap** (`/powermap`) — *Stub (Phase 5).* International alliances, treaties, diplomatic relationships, and influence blocs.

### Non-Negotiable Data & Design Rules
- Prioritize publicly available, appropriately licensed datasets.
- Preserve original publication timestamps (`occurred_at`, `published_at`) and canonical source URLs (`original_url`) on every record.
- Explicitly distinguish `verified_fact`, `corroborated_report`, `unverified_report`, and `analysis` (`EpistemicBadge`).
- Never fabricate geopolitical events, coordinates, or country associations; clearly separate simulated preview toggles from live records.
- Dark navy and charcoal interface (`#070B14`, `#0B1120`), brass (`#D4A359`) and sky (`#7DD3FC`) accents, `Newsreader` serif + `Inter` sans + `JetBrains Mono` typography.

---

## 2. Tech Stack & Local Environment Notes

- **Framework:** Next.js `16.5.1` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`)
- **Language:** TypeScript (`strict: true`, `allowImportingTsExtensions: true`)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/turbopack`)
- **Mapping:** `maplibre-gl` `6.22.0` + Natural Earth `110m` country polygons (`public/geo/countries-110m.geojson`, 177 territories)
- **Database & ORM:** Supabase (PostgreSQL 17 + PostGIS `3.3.7` in `extensions`) + Drizzle ORM + `@supabase/supabase-js` `2.120.0`
- **Validation:** Zod `4.6.7`

### Windows / Runtime Solutions Already Implemented
1. **PowerShell script policy:** `npm.ps1` is blocked on this Windows machine; commands run via `npm.cmd` / `npx.cmd`.
2. **Turbopack on Windows (Node `v24.22.1`):** `next.config.ts` sets `experimental.turbopackPluginRuntimeStrategy = "forceWorkerThreads"` when `process.platform === "win32"` to avoid loopback socket `EACCES` errors.
3. **MapLibre GL v6 Web Worker under Turbopack:** Copied `node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs` to `public/workers/maplibre-gl-worker.mjs` (ignored in `eslint.config.mjs`) and configured `setWorkerUrl("/workers/maplibre-gl-worker.mjs")` in `GeoPulseMap.tsx`.
4. **MapLibre CSS `position: relative`:** Wrapped the MapLibre container inside `<div className="absolute inset-0">` within a `flex-1` container so `/` and `/geopulse` fill 100% of the remaining viewport height with zero vertical scrollbar.
5. **Node Native TS Execution:** `package.json` `test`, `ingest:gdelt`, and `ingest:live` scripts run directly on Node `v24.22.1` with explicit `.ts` relative imports (zero extra test/TS-runner dependencies).

---

## 3. Supabase Database & Live Data Status

- **Supabase Project:** `parthsapkal's Project` (`ap-southeast-1`, Postgres 17, PostGIS `3.3.7`)
- **`.env.local`:** Configured (Git-ignored) with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key). Server-side writes use `SUPABASE_SERVICE_ROLE_KEY` (documented in `.env.example`, never exposed to client components).
- **Migrations Applied (`src/db/migrations/`):**
  - `0000_initial_kosmos_schema.sql` — Enums, 10 tables (`sources`, `countries`, `events`, `event_countries`, `event_sources`, `country_relationships`, `briefings`, `briefing_countries`, `briefing_events`, `briefing_sources`), GIST/FK indexes, and RLS enabled on all tables.
  - `0001_grant_public_read_access.sql` — Least-privilege `GRANT USAGE` + `GRANT SELECT` on all 10 tables for `anon, authenticated` (public writes blocked).
  - `0002_ingestion_metadata_and_constraints.sql` — Added `'unverified_report'` to `epistemic_status`, made `events.lat/lng/location_name/location_precision` nullable, added `publisher_domain`, `language`, `metadata` to `event_sources`, and added `sources_name_idx` + partial `events_external_id_idx` unique indexes.
- **Current Live Row Counts in Supabase:**
  - `sources`: **3** (`GDELT Project DOC 2.0`, `GDELT Project v2 Events`, `UN News`)
  - `countries`: **177** (seeded from Natural Earth `110m`)
  - `events`: **22** (`10` geolocated GDELT v2 events + `12` UN News dispatches)
  - `event_sources`: **22**
  - `event_countries`: **25**

---

## 4. Phase 2 Features Implemented

### A. Ingestion Pipeline (`src/lib/ingestion/` & `scripts/`)
- **`gdelt.ts` (`GDELT Project DOC 2.0`):** Bounded `ArtList` client (`maxRecords <= 50`, `15s` timeout, retry/backoff). *(Note: `api.gdeltproject.org:443` timed out from this local network, so live ingestion uses `data.gdeltproject.org` and `news.un.org`.)*
- **`gdelt-v2-events.ts` (`GDELT Project v2 Events`):** Fetches `data.gdeltproject.org/gdeltv2/lastupdate.txt`, downloads & unzips `.export.CSV.zip` using `node:zlib`, filters for geopolitical CAMEO events with recognized state actors, extracts verified `ActionGeo_Lat/Long` coordinates and `SOURCEURL`, and tags `unverified_report`.
- **`un-news.ts` (`UN News`):** Fetches official `news.un.org` RSS feed, strips HTML cleanly, preserves `pubDate` and UN story URLs, identifies countries conservatively from headlines, keeps coordinates `null` (never invented), and tags `corroborated_report`.
- **`normalize.ts` & `repository.ts`:** URL canonicalization (`utm_*` stripping), SHA-256 deterministic deduplication (`gdelt-doc:`, `gdelt-v2:`, `un-news:`), rollback of orphaned `events` if `event_sources` insert fails, and `SupabaseIngestionRepository` via `getSupabaseAdminClient()`.
- **CLI Runners:** `npm.cmd run ingest:gdelt` and `npm.cmd run ingest:live` (no unrestricted public HTTP ingestion endpoint).

### B. Read APIs & Query Layer (`src/lib/queries/` & `src/app/api/`)
- `GET /api/health` — Live Supabase reachability & config check.
- `GET /api/events` — Zod-validated filterable/paginated query (`category`, `epistemicStatus`, `country`, `q`, `days`, `hasCoordinates`, `limit`, `offset`, `format=geojson`).
- `GET /api/countries` — Returns all 177 countries with live `eventCount`.

### C. GeoPulse (`/` & `/geopulse`) & Global Event Tracker (`/tracker`)
- **`GeoPulseMap.tsx`:** Compact `56px` menu bar + full-viewport interactive map (`0px` vertical overflow), 3-way Map Style Switcher (`Dark Vector` via OpenFreeMap Dark, `Tactical Grid` via Natural Earth + graticule, `Physical Terrain` via Esri World Imagery + Esri Boundaries/Places), 7-color `MAPCOLOR7` country fills, category/time filters, live record count indicator, geolocated event markers + Event Detail Card, Country Intelligence Drawer on country click (with `/tracker?country=ISO3` deep link), and optional `Simulated Nodes` toggle.
- **`EventTrackerClient.tsx` (`/tracker`):** Chronological ledger with 5 filters (search, category, verification tier, 177-country dropdown, time window), UTC timestamps, preserved external links, and `Locate on GeoPulse` / `Inspect on GeoPulse` links.

---

## 5. Verified File Map

```text
public/
  geo/countries-110m.geojson
  workers/maplibre-gl-worker.mjs
scripts/
  ingest-gdelt.ts
  ingest-live.ts
docs/
  INGESTION.md
  KOSMOS_HANDOFF.md
src/
  app/
    globals.css, layout.tsx, favicon.ico
    api/
      countries/route.ts
      events/route.ts
      health/route.ts
    (platform)/
      layout.tsx
      page.tsx                          # Full-viewport GeoPulse map
      geopulse/page.tsx                 # GeoPulse map
      tracker/page.tsx                  # Global Event Tracker
      methodology/page.tsx              # Epistemic standards & public sources
      dependencies/page.tsx             # Phase 3 stub
      explained/page.tsx                # Phase 4 stub
      powermap/page.tsx                 # Phase 5 stub
  components/
    layout/ (SiteFooter.tsx, SiteHeader.tsx, UtcClock.tsx)
    modules/ (ModuleStubView.tsx)
    ui/ (EpistemicBadge.tsx, SimulatedDataBanner.tsx, SourceAttribution.tsx)
  db/
    index.ts
    migrations/
      0000_initial_kosmos_schema.sql
      0001_grant_public_read_access.sql
      0002_ingestion_metadata_and_constraints.sql
    schema/
      index.ts, enums.ts, sources.ts, countries.ts,
      events.ts, relationships.ts, briefings.ts
  lib/
    data/ (event-categories.ts, platform-data.ts)
    geo/ (map-styles.ts)
    ingestion/
      gdelt.ts, gdelt-v2-events.ts, un-news.ts, normalize.ts,
      seed-reference.ts, repository.ts, ingest-gdelt.ts,
      ingest-live-feeds.ts, types.ts
      __tests__/gdelt-ingestion.test.ts
    queries/
      event-dto.ts, events.ts
      __tests__/events-query.test.ts
    supabase/ (admin.ts, client.ts)
  modules/
    geopulse/GeoPulseMap.tsx
    tracker/EventTrackerClient.tsx
  types/kosmos.ts
```

---

## 6. Verification Status & Next Steps

- **`npm.cmd test`:** `10/10` tests passing across 4 suites (`gdelt-ingestion.test.ts`, `events-query.test.ts`).
- **`npm.cmd run typecheck` & `npm.cmd run lint`:** Passing (`0` errors, `0` warnings).
- **Browser Verified (`http://localhost:3000/geopulse` & `/tracker`):** `22` live records, `10` geolocated map markers, working Country Intelligence Drawer, `0` console errors.
- **Next Recommended Phases:**
  - **Phase 3 (`World Dependencies`):** UN Comtrade, World Bank WDI, energy/mineral dependency ingestion into `country_relationships` + D3 flow visualizations.
  - **Phase 4 (`World Explained`):** Structured editorial briefings (`briefings`, `briefing_countries`, `briefing_events`, `briefing_sources`).
  - **Phase 5 (`PowerMap`):** Alliances & diplomatic network graphs (`country_relationships`).
