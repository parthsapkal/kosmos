-- Grant service_role server-side read/write privileges for automated ingestion (Edge Functions & backend runners)
GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.sources,
  public.countries,
  public.events,
  public.event_countries,
  public.event_sources,
  public.country_relationships,
  public.country_indicators,
  public.briefings,
  public.briefing_countries,
  public.briefing_events,
  public.briefing_sources
TO service_role;
