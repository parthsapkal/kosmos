-- Add disaster (USGS seismic, NASA EONET natural hazards) and humanitarian (GDACS / UN relief) categories

ALTER TYPE public.event_category ADD VALUE IF NOT EXISTS 'disaster';
ALTER TYPE public.event_category ADD VALUE IF NOT EXISTS 'humanitarian';
