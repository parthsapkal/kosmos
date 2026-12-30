# KOSMOS

> **Understand the world. Connect the dots.**  
> Geopolitical intelligence and global exploration platform built on public data, clear epistemic standards, and interactive geospatial visualization.

**Live Platform:** [kosmosgeo.vercel.app](https://kosmosgeo.vercel.app) · [kosmos-theta-three.vercel.app](https://kosmos-theta-three.vercel.app)  
**Detailed Guide PDF:** [docs/KOSMOS_How_It_Works_and_User_Guide.pdf](./docs/KOSMOS_How_It_Works_and_User_Guide.pdf)

---

## How KOSMOS Works

KOSMOS turns continuously synced open geopolitical feeds, multilateral trade/energy statistics, and official diplomatic registries into a cohesive five-module atlas without fabricating events or republishing copyrighted full-text articles.

```text
┌───────────────────────────┐      ┌─────────────────────────────────────┐      ┌───────────────────────┐      ┌──────────────────────────┐
│  1. Public Data Feeds     │      │  2. Automated Ingestion Pipeline    │      │  3. Supabase Postgres │      │  4. Next.js APIs & UI    │
│  • GDELT v2 CSV (15-min)  │ ───► │  • pg_cron (0 */2 * * * UTC)        │ ───► │  • 11 tables          │ ───► │  • 6 Zod-guarded APIs    │
│  • UN News RSS            │      │  • Edge Fn: sync-live-feeds         │      │  • Events + sources   │      │  • Three.js 3D Globe     │
│  • UN Comtrade & WDI      │      │  • Meta / lead <p> news summaries   │      │  • Trade & alliances  │      │  • MapLibre 2D Atlas     │
│  • OWID Energy & Treaties │      │  • Entity decode + URL deduplication│      │  • Briefings          │      │  • Drawers & Event Feed  │
└───────────────────────────┘      └─────────────────────────────────────┘      └───────────────────────┘      └──────────────────────────┘
```

---

## First-Screen 3D Earth Entry Experience

Opening `/` loads `GeoPulseEntryExperience` (`src/modules/entry/GeoPulseEntryExperience.tsx`) and dynamically mounts a client-only **Three.js** planetary globe (`EarthGlobeCanvas.tsx`):

- **Custom GLSL Planet Surface:** Combines sunlit Earth textures, soft day/night solar terminator shading, night-side city lights, ocean specular glint, an independently rotating cloud layer, starfield, and Rayleigh-style blue horizon scatter.
- **Continuous Orbital Descent:** Clicking Earth animates a `2350ms` descent through the atmosphere and clouds straight into the pre-mounted **MapLibre GL JS** map (`center: [16, 20]`, `zoom: 2.05`).
- **Accessibility & Controls:** Respects `prefers-reduced-motion: reduce`, skips automatically on repeat visits (`localStorage` key `kosmos.entry.seen.v1`) or deep links (`?country=` / `?event=`), provides a visible **Skip Intro** control, falls back gracefully if WebGL is unavailable, and supports replay via `?intro=replay` (**Earth entry**).

---

## Five Core Modules

| Module | Route | What It Does & How It Is Used |
| :--- | :--- | :--- |
| **GeoPulse** | `/` · `/geopulse` | Full-viewport continuous-scroll MapLibre globe (`renderWorldCopies: true`) with 3 visual styles (*Earth Satellite*, *Night Vector*, *Atlas Grid*), 7 event topic filters, time windows (`24h` / `7d` / `30d` / `All`), guided region flights, 177-territory hover telemetry, Country Intelligence Drawer, clickable summarized event pins, and an optional labeled **Demo pins** toggle. |
| **World Dependencies** | `/dependencies` | Interactive bilateral trade and resource reliance explorer across 5 strategic commodities (`HS 2709` Crude Oil, `HS 2711` Natural Gas & LNG, `HS 8542` Semiconductors, `HS 1001` Wheat, `HS 2603` Copper), showing partner dollar share, top-3 concentration, U.S. EIA maritime chokepoints, and World Bank / OWID energy indicators. |
| **World Explained** | `/explained` · `/explained/[slug]` | Long-form geopolitical briefings filterable by country (`ISO3`), explicitly separating **Verified Facts** from structured **Analysis** (historical roots, actor motivations, consequences), cross-linked to GeoPulse events and primary citations. |
| **PowerMap** | `/powermap` | Explores defense alliances, treaties, diplomatic compacts, and sanctions by country, relationship domain, or multilateral bloc (`NATO`, `EU`, `BRICS+`, `ASEAN`, `Quad`, `G7`, etc.) with antimeridian-safe great-circle arcs (`buildAntimeridianSafeArc`). |
| **Global Event Tracker** | `/tracker` | Searchable chronological intelligence feed (`25` records/page) with keyword search (`q`), category, epistemic status, country (`ISO3`), and time-window filters, preserving UTC timestamps and original source links. |

Every record's verification methodology and open licensing registry is documented in-app at **`/methodology`**.

---

## Automated Ingestion & Real News Summarization

Live event nodes stay current automatically without manual intervention:

1. **Scheduled Background Sync:** Supabase executes an active `pg_cron` schedule (`kosmos-sync-live-feeds`, `0 */2 * * *` — every 2 hours UTC), invoking the deployed Supabase Edge Function `supabase/functions/sync-live-feeds/index.ts` authenticated via Vault (`x-kosmos-cron-token`).
2. **Multi-Feed Discovery:** Pulls geolocated events from **GDELT v2 Events** (filtered for geopolitical actors and URLs), official multilateral dispatches from **UN News RSS** and **GDACS Alerts**, and real-time physical telemetry from **USGS Earthquakes (M4.5+)** and **NASA EONET**.
3. **Robots-Compliant Link-Preview Summaries (No Body Scraping):** Identifies transparently as `KOSMOS-Metadata-Bot/1.0 (+https://kosmosgeo.vercel.app/methodology)`, checks each domain's `/robots.txt` and `nosnippet` / `max-snippet:0` directives before fetching, reads only `<head>` OpenGraph / meta preview tags (`<meta name="description">`, `og:description`, `twitter:description`), and never scrapes copyrighted article `<body>` paragraphs.
4. **Quality & Copyright Guardrails:** Decodes HTML entities, cleans boilerplate URL titles, rejects non-geopolitical noise or stub pages lacking a valid summary, re-anchors mismatched GDELT coordinates (`location-resolver.ts`), deduplicates idempotently by canonical URL and external ID, and links readers directly to the publisher.

---

## Epistemic Classification (`/methodology`)

Every event, flow, treaty, and briefing carries an explicit verification status so users can distinguish verified empirical data from news reporting or commentary:

- **`verified_fact`** — Empirical statistics, official charters, or multilateral registries (World Bank WDI, UN Comtrade, OWID Energy, NATO, EU/UN Sanctions).
- **`corroborated_report`** — Event reporting corroborated across independent feeds or official multilateral dispatches (e.g., UN News).
- **`unverified_report`** — Automated single-source media reports (e.g., GDELT items) awaiting independent corroboration.
- **`analysis`** — Structured contextual interpretation in *World Explained*; never presented as raw empirical fact.
- **`simulated`** — Clearly labeled illustration toggle (*Demo pins*) kept strictly separate from live records.

---

## Architecture, Database & APIs

### Repository Structure
- `src/app/(platform)/` — Next.js App Router pages (`/`, `/geopulse`, `/dependencies`, `/explained`, `/explained/[slug]`, `/powermap`, `/tracker`, `/methodology`)
- `src/app/api/` — Read-only Zod-validated API routes (`/api/health`, `/api/countries`, `/api/events`, `/api/dependencies`, `/api/powermap`, `/api/briefings`, `/api/briefings/[slug]`)
- `src/modules/` — UI and map modules (`entry`, `geopulse`, `dependencies`, `explained`, `powermap`, `tracker`)
- `src/lib/ingestion/` — GDELT DOC 2.0, GDELT v2 CSV, UN News RSS, World Bank, OWID, and UN Comtrade ingestion modules
- `src/lib/queries/` — Zod query schemas and DTO mappers for public APIs
- `src/db/` — Drizzle ORM schema definitions and database utilities
- `supabase/functions/sync-live-feeds/` — Production Deno Edge Function for 2-hour live sync and backfill cleanup

### Core Database Tables (`public`)
- `countries`, `sources`
- `events`, `event_sources`, `event_countries`
- `country_indicators`, `country_relationships`
- `briefings`, `briefing_countries`, `briefing_events`, `briefing_sources`

### Security Boundaries
- All public Next.js API routes are read-only and validate every query string with Zod before querying Supabase.
- `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, and `kosmos_cron_token` are strictly server/Vault-only and never exposed in browser bundles or public responses.

---

## Local Development & Scripts

### 1. Configure Environment
Copy `.env.example` to `.env.local` and supply your Supabase values:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-or-secret-key
DATABASE_URL=postgresql://...
```

### 2. Run & Verify Locally

```bash
npm install
npm run dev          # Start Next.js development server at http://localhost:3000
npm run typecheck    # TypeScript check (tsc --noEmit)
npm run lint         # ESLint check
npm test             # Run unit test suite (ingestion, query DTOs, map arc helpers)
npm run build        # Production Next.js build
```

### 3. Manual Data Ingestion & Database Commands

```bash
npm run ingest:live           # Sync GDELT v2 + UN News live feeds locally
npm run ingest:gdelt          # Run GDELT DOC 2.0 article ingestion
npm run ingest:dependencies   # Sync UN Comtrade, World Bank WDI & OWID datasets
npm run db:generate           # Generate Drizzle migrations
npm run db:push               # Push Drizzle schema changes
```
