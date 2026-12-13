-- Phase 3: World Dependencies schema constraints and per-country macro indicators

CREATE UNIQUE INDEX IF NOT EXISTS country_relationships_idempotent_idx
  ON country_relationships (source_iso3, target_iso3, domain, relationship_type, period_year);

CREATE TABLE IF NOT EXISTS country_indicators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country_iso3 CHAR(3) NOT NULL REFERENCES countries(iso3) ON DELETE CASCADE,
  indicator_code TEXT NOT NULL,
  indicator_name TEXT NOT NULL,
  metric_value NUMERIC(18, 4) NOT NULL,
  metric_unit TEXT NOT NULL,
  period_year INTEGER NOT NULL,
  epistemic_status epistemic_status NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT false,
  source_id UUID NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,
  original_url TEXT NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS country_indicators_unique_idx
  ON country_indicators (country_iso3, indicator_code, period_year);

CREATE INDEX IF NOT EXISTS country_indicators_source_id_idx
  ON country_indicators (source_id);

ALTER TABLE country_indicators ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read country_indicators" ON country_indicators;
CREATE POLICY "Public read country_indicators"
  ON country_indicators FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON TABLE public.country_indicators TO anon, authenticated;
