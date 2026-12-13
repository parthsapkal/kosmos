-- KOSMOS Initial Database Schema (PostgreSQL + PostGIS)
-- Uses Supabase's `extensions` schema for PostGIS and pgcrypto.

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

DO $$ BEGIN
  CREATE TYPE reliability_tier AS ENUM (
    'primary_official',
    'multilateral',
    'academic_ngo',
    'news_aggregator'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE event_category AS ENUM (
    'conflict',
    'diplomacy',
    'election',
    'economy_trade',
    'energy_resource',
    'security',
    'governance'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE epistemic_status AS ENUM (
    'verified_fact',
    'corroborated_report',
    'analysis'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE location_precision AS ENUM (
    'exact',
    'city',
    'region',
    'country'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE event_country_role AS ENUM (
    'primary_location',
    'actor',
    'affected',
    'mediator'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE relationship_domain AS ENUM (
    'alliance',
    'diplomatic',
    'trade',
    'energy',
    'critical_mineral',
    'sanction',
    'treaty'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE relationship_directionality AS ENUM (
    'directed',
    'bidirectional'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE briefing_status AS ENUM (
    'draft',
    'published'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  organization TEXT NOT NULL,
  base_url TEXT NOT NULL,
  license_type TEXT NOT NULL,
  attribution_text TEXT NOT NULL,
  reliability_tier reliability_tier NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS countries (
  iso3 CHAR(3) PRIMARY KEY,
  iso2 CHAR(2) NOT NULL,
  name TEXT NOT NULL,
  official_name TEXT NOT NULL,
  region TEXT NOT NULL,
  subregion TEXT,
  capital TEXT,
  centroid_lat DOUBLE PRECISION NOT NULL,
  centroid_lng DOUBLE PRECISION NOT NULL,
  geom extensions.geometry(Geometry, 4326),
  metadata JSONB
);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  category event_category NOT NULL,
  severity_level INTEGER,
  occurred_at TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  location_name TEXT NOT NULL,
  location_precision location_precision NOT NULL,
  geom extensions.geometry(Geometry, 4326),
  epistemic_status epistemic_status NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT false,
  external_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS event_countries (
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  country_iso3 CHAR(3) NOT NULL REFERENCES countries(iso3) ON DELETE CASCADE,
  role event_country_role NOT NULL,
  PRIMARY KEY (event_id, country_iso3, role)
);

CREATE TABLE IF NOT EXISTS event_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,
  original_url TEXT NOT NULL,
  original_title TEXT,
  author TEXT,
  external_item_id TEXT,
  source_published_at TIMESTAMPTZ NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS event_sources_source_external_idx
  ON event_sources(source_id, external_item_id);

CREATE TABLE IF NOT EXISTS country_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_iso3 CHAR(3) NOT NULL REFERENCES countries(iso3) ON DELETE CASCADE,
  target_iso3 CHAR(3) NOT NULL REFERENCES countries(iso3) ON DELETE CASCADE,
  domain relationship_domain NOT NULL,
  relationship_type TEXT NOT NULL,
  directionality relationship_directionality NOT NULL,
  metric_value NUMERIC(18, 4),
  metric_unit TEXT,
  period_year INTEGER,
  epistemic_status epistemic_status NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT false,
  source_id UUID NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,
  original_url TEXT NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS briefings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  status briefing_status NOT NULL DEFAULT 'draft',
  verified_facts JSONB NOT NULL,
  analysis_sections JSONB NOT NULL,
  reading_time_minutes INTEGER NOT NULL,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_simulated BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS briefing_countries (
  briefing_id UUID NOT NULL REFERENCES briefings(id) ON DELETE CASCADE,
  country_iso3 CHAR(3) NOT NULL REFERENCES countries(iso3) ON DELETE CASCADE,
  PRIMARY KEY (briefing_id, country_iso3)
);

CREATE TABLE IF NOT EXISTS briefing_events (
  briefing_id UUID NOT NULL REFERENCES briefings(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  PRIMARY KEY (briefing_id, event_id)
);

CREATE TABLE IF NOT EXISTS briefing_sources (
  briefing_id UUID NOT NULL REFERENCES briefings(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,
  citation_url TEXT NOT NULL,
  citation_note TEXT,
  PRIMARY KEY (briefing_id, source_id)
);

-- Core spatial, temporal, and foreign-key indexes
CREATE INDEX IF NOT EXISTS events_occurred_at_idx ON events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS events_geom_gix ON events USING GIST (geom);
CREATE INDEX IF NOT EXISTS countries_geom_gix ON countries USING GIST (geom);
CREATE INDEX IF NOT EXISTS event_countries_country_iso3_idx ON event_countries (country_iso3);
CREATE INDEX IF NOT EXISTS event_sources_event_id_idx ON event_sources (event_id);
CREATE INDEX IF NOT EXISTS relationships_source_target_idx
  ON country_relationships (source_iso3, target_iso3, domain);
CREATE INDEX IF NOT EXISTS relationships_target_iso3_idx ON country_relationships (target_iso3);
CREATE INDEX IF NOT EXISTS relationships_source_id_idx ON country_relationships (source_id);
CREATE INDEX IF NOT EXISTS briefing_countries_country_iso3_idx ON briefing_countries (country_iso3);
CREATE INDEX IF NOT EXISTS briefing_events_event_id_idx ON briefing_events (event_id);
CREATE INDEX IF NOT EXISTS briefing_sources_source_id_idx ON briefing_sources (source_id);

-- Row Level Security: public read-only access for reference data; writes reserved for server/service roles
ALTER TABLE sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE country_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE briefings ENABLE ROW LEVEL SECURITY;
ALTER TABLE briefing_countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE briefing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE briefing_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read sources" ON sources;
CREATE POLICY "Public read sources" ON sources FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read countries" ON countries;
CREATE POLICY "Public read countries" ON countries FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read events" ON events;
CREATE POLICY "Public read events" ON events FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read event_countries" ON event_countries;
CREATE POLICY "Public read event_countries" ON event_countries FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read event_sources" ON event_sources;
CREATE POLICY "Public read event_sources" ON event_sources FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read country_relationships" ON country_relationships;
CREATE POLICY "Public read country_relationships" ON country_relationships FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read published briefings" ON briefings;
CREATE POLICY "Public read published briefings" ON briefings FOR SELECT TO anon, authenticated USING (status = 'published');

DROP POLICY IF EXISTS "Public read briefing_countries" ON briefing_countries;
CREATE POLICY "Public read briefing_countries" ON briefing_countries FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read briefing_events" ON briefing_events;
CREATE POLICY "Public read briefing_events" ON briefing_events FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public read briefing_sources" ON briefing_sources;
CREATE POLICY "Public read briefing_sources" ON briefing_sources FOR SELECT TO anon, authenticated USING (true);
