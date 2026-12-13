-- Phase 2, Task 1: Support single-source media reporting metadata, nullable event coordinates,
-- and idempotent source/event unique constraints.

ALTER TYPE epistemic_status ADD VALUE IF NOT EXISTS 'unverified_report';

ALTER TABLE events
  ALTER COLUMN lat DROP NOT NULL,
  ALTER COLUMN lng DROP NOT NULL,
  ALTER COLUMN location_name DROP NOT NULL,
  ALTER COLUMN location_precision DROP NOT NULL;

ALTER TABLE event_sources
  ADD COLUMN IF NOT EXISTS publisher_domain TEXT,
  ADD COLUMN IF NOT EXISTS language TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS sources_name_idx
  ON sources (name);

CREATE UNIQUE INDEX IF NOT EXISTS events_external_id_idx
  ON events (external_id)
  WHERE external_id IS NOT NULL;
