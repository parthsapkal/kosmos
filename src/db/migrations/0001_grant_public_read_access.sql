-- Grant least-privilege read-only SELECT access to Supabase Data API roles (protected by RLS policies)
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON TABLE
  public.sources,
  public.countries,
  public.events,
  public.event_countries,
  public.event_sources,
  public.country_relationships,
  public.briefings,
  public.briefing_countries,
  public.briefing_events,
  public.briefing_sources
TO anon, authenticated;
