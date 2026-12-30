"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  AttributionControl,
  type GeoJSONSource,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  Compass,
  Flame,
  FlaskConical,
  Globe2,
  Layers,
  MapPin,
  Network,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { SourceAttribution } from "@/components/ui/SourceAttribution";
import { EVENT_CATEGORIES, getCategoryMeta } from "@/lib/data/event-categories";
import {
  getImportanceMeta,
  IMPORTANCE_TIERS,
} from "@/lib/data/event-importance";
import { PHASE1_PREVIEW_MARKERS } from "@/lib/data/platform-data";
import {
  COUNTRY_FILL_COLOR_EXPRESSION,
  MAP_THEME_OPTIONS,
  OPENFREEMAP_DARK_STYLE_URL,
  PHYSICAL_TERRAIN_STYLE,
  TACTICAL_CHARCOAL_STYLE,
  type MapThemeId,
} from "@/lib/geo/map-styles";
import type { CountrySummaryDto, EventRecordDto } from "@/lib/queries/events";
import type {
  EpistemicStatus,
  EventCategory,
  PreviewSignalMarker,
} from "@/types/kosmos";
import {
  buildEventNodesGeoJson,
  buildSelectedEventArcsGeoJson,
  CLUSTERED_EVENTS_SOURCE_ID,
  EVENT_INTERACTIVE_LAYERS,
  syncLiveEventMapLayers,
  type LiveEventLayerSyncOptions,
} from "./geopulse-layers";

interface CountryFeatureInfo {
  iso3: string;
  name: string;
  region?: string;
  subregion?: string;
  lngLat?: [number, number];
}

function ensureInteractiveCountryOverlay(map: MapLibreMap) {
  if (!map.getSource("countries")) {
    map.addSource("countries", {
      type: "geojson",
      data: "/geo/countries-110m.geojson",
      generateId: true,
    });
  }

  const firstSymbolLayerId = map
    .getStyle()
    .layers?.find((layer) => layer.type === "symbol")?.id;

  if (!map.getLayer("country-fills")) {
    map.addLayer(
      {
        id: "country-fills",
        type: "fill",
        source: "countries",
        paint: {
          "fill-color": COUNTRY_FILL_COLOR_EXPRESSION,
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            0.72,
            0.46,
          ],
        },
      },
      firstSymbolLayerId
    );
  }

  if (!map.getLayer("country-hover-outline")) {
    map.addLayer(
      {
        id: "country-hover-outline",
        type: "line",
        source: "countries",
        paint: {
          "line-color": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            "#E5BD7E",
            "rgba(148, 163, 184, 0.25)",
          ],
          "line-width": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            1.4,
            0.6,
          ],
        },
      },
      firstSymbolLayerId
    );
  }
}

function getStyleForTheme(theme: MapThemeId): string | StyleSpecification {
  switch (theme) {
    case "dark-vector":
      return OPENFREEMAP_DARK_STYLE_URL;
    case "physical-terrain":
      return PHYSICAL_TERRAIN_STYLE;
    case "tactical-charcoal":
    default:
      return TACTICAL_CHARCOAL_STYLE;
  }
}

function extractCountryProps(
  props: Record<string, string> | undefined
): CountryFeatureInfo | null {
  if (!props) return null;
  const name = props.NAME || props.ADMIN || "Territory";
  const iso3 =
    props.ISO_A3 && props.ISO_A3 !== "-99"
      ? props.ISO_A3
      : props.ISO_A3_EH && props.ISO_A3_EH !== "-99"
        ? props.ISO_A3_EH
        : props.ADM0_A3 || "---";
  return {
    iso3,
    name,
    region: props.REGION_UN,
    subregion: props.SUBREGION,
  };
}

function formatUtcShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export interface GeoPulseMapProps {
  entryConcealed?: boolean;
  settleTrigger?: number;
  onReplayIntro?: () => void;
}

export function GeoPulseMap({
  entryConcealed = false,
  settleTrigger = 0,
  onReplayIntro,
}: GeoPulseMapProps = {}) {
  const searchParams = useSearchParams();
  const initialCountryParam = (
    searchParams.get("country") ?? ""
  ).toUpperCase();
  const initialEventParam = searchParams.get("event") ?? "";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const attributionRef = useRef<AttributionControl | null>(null);
  const markerInstancesRef = useRef<Marker[]>([]);

  const [theme, setTheme] = useState<MapThemeId>("physical-terrain");
  const [categoryFilter, setCategoryFilter] = useState<EventCategory | "">("");
  const [epistemicFilter, setEpistemicFilter] = useState<EpistemicStatus | "">(
    ""
  );
  const [priorityFilter, setPriorityFilter] = useState<"" | "high" | "elevated">(
    ""
  );
  const [daysFilter, setDaysFilter] = useState<string>("");
  const [searchInput, setSearchInput] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const [clusterEnabled, setClusterEnabled] = useState(true);
  const [heatmapEnabled, setHeatmapEnabled] = useState(false);
  const [showSimulatedNodes, setShowSimulatedNodes] = useState(false);
  const [showModuleDock, setShowModuleDock] = useState(false);
  const [showIndexLegend, setShowIndexLegend] = useState(false);

  const [events, setEvents] = useState<EventRecordDto[]>([]);
  const [totalEvents, setTotalEvents] = useState(0);
  const [countriesList, setCountriesList] = useState<CountrySummaryDto[]>([]);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const [hoveredCountry, setHoveredCountry] =
    useState<CountryFeatureInfo | null>(null);
  const [selectedCountry, setSelectedCountry] =
    useState<CountryFeatureInfo | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<EventRecordDto | null>(
    null
  );
  const [selectedSimNode, setSelectedSimNode] =
    useState<PreviewSignalMarker | null>(null);

  const countryByIso3 = useMemo(() => {
    const map = new Map<string, CountrySummaryDto>();
    for (const c of countriesList) {
      map.set(c.iso3, c);
    }
    return map;
  }, [countriesList]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const nodesBundle = useMemo(
    () => buildEventNodesGeoJson(events, countryByIso3),
    [events, countryByIso3]
  );

  const arcsGeoJson = useMemo(
    () =>
      buildSelectedEventArcsGeoJson(
        selectedEvent,
        nodesBundle.coordById,
        countryByIso3
      ),
    [selectedEvent, nodesBundle.coordById, countryByIso3]
  );

  const eventsByIdRef = useRef<Map<string, EventRecordDto>>(new Map());
  const coordByIdRef = useRef<Map<string, [number, number]>>(new Map());
  const layerSyncOptionsRef = useRef<LiveEventLayerSyncOptions>({
    nodesGeoJson: nodesBundle.featureCollection,
    arcsGeoJson,
    clusterEnabled,
    heatmapEnabled,
    selectedEventId: selectedEvent?.id ?? null,
  });

  useEffect(() => {
    eventsByIdRef.current = nodesBundle.eventsById;
    coordByIdRef.current = nodesBundle.coordById;
    layerSyncOptionsRef.current = {
      nodesGeoJson: nodesBundle.featureCollection,
      arcsGeoJson,
      clusterEnabled,
      heatmapEnabled,
      selectedEventId: selectedEvent?.id ?? null,
    };
  }, [
    nodesBundle,
    arcsGeoJson,
    clusterEnabled,
    heatmapEnabled,
    selectedEvent,
  ]);

  const queryKey = `${categoryFilter}:${epistemicFilter}:${priorityFilter}:${daysFilter}:${searchQuery}:${refreshTick}`;
  const dataLoading = loadedQueryKey !== queryKey;

  useEffect(() => {
    let cancelled = false;

    const params = new URLSearchParams();
    params.set("limit", "500");
    if (categoryFilter) params.set("category", categoryFilter);
    if (epistemicFilter) params.set("epistemicStatus", epistemicFilter);
    if (priorityFilter) {
      params.set("priority", priorityFilter);
      params.set("sort", "importance");
    }
    if (daysFilter) params.set("days", daysFilter);
    if (searchQuery) params.set("q", searchQuery);

    Promise.all([
      fetch(`/api/events?${params.toString()}`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/countries").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([ej, cj]) => {
        if (cancelled) return;
        if (ej) {
          setEvents((ej.events ?? []) as EventRecordDto[]);
          setTotalEvents(Number(ej.total ?? 0));
        }
        if (cj) {
          setCountriesList((cj.countries ?? []) as CountrySummaryDto[]);
        }
      })
      .catch(() => {
        // Keep UI responsive even if an offline network error occurs
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedQueryKey(queryKey);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    categoryFilter,
    epistemicFilter,
    priorityFilter,
    daysFilter,
    searchQuery,
    refreshTick,
    queryKey,
  ]);

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let map: MapLibreMap;
    try {
      setWorkerUrl("/workers/maplibre-gl-worker.mjs");
      map = new MapLibreMap({
        container: containerRef.current,
        style: getStyleForTheme("physical-terrain"),
        center: [16, 20],
        zoom: 2.05,
        minZoom: 1.25,
        maxZoom: 8,
        attributionControl: false,
        renderWorldCopies: true,
      });
    } catch {
      requestAnimationFrame(() => {
        setMapError(
          "Interactive WebGL map could not initialize in this browser context."
        );
      });
      return;
    }

    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: true }), "top-right");

    const attr = new AttributionControl({
      compact: true,
      customAttribution: MAP_THEME_OPTIONS[0].attribution,
    });
    attributionRef.current = attr;
    map.addControl(attr, "bottom-right");

    let hoveredId: string | number | null = null;

    map.on("style.load", () => {
      ensureInteractiveCountryOverlay(map);
      syncLiveEventMapLayers(map, layerSyncOptionsRef.current);
    });

    for (const layerId of EVENT_INTERACTIVE_LAYERS) {
      map.on("mouseenter", layerId, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", layerId, () => {
        map.getCanvas().style.cursor = "";
      });
    }

    map.on("click", "live-clusters", async (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) return;
      const clusterId = feature.properties?.cluster_id;
      const source = map.getSource(CLUSTERED_EVENTS_SOURCE_ID) as
        | GeoJSONSource
        | undefined;
      if (typeof clusterId !== "number" || !source) return;
      try {
        const expansionZoom = await source.getClusterExpansionZoom(clusterId);
        const coords = (feature.geometry as GeoJSON.Point).coordinates as [
          number,
          number,
        ];
        map.easeTo({
          center: coords,
          zoom: Math.min(expansionZoom + 0.35, 7.5),
          duration: 550,
        });
      } catch {
        // Ignore transient cluster expansion error
      }
    });

    const handleSelectPointLayer = (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const evtId = feature?.properties?.id;
      if (typeof evtId !== "string") return;
      const evt = eventsByIdRef.current.get(evtId);
      if (!evt) return;
      setSelectedCountry(null);
      setSelectedSimNode(null);
      setSelectedEvent(evt);
      const coords = coordByIdRef.current.get(evtId) ?? [
        e.lngLat.lng,
        e.lngLat.lat,
      ];
      map.flyTo({
        center: coords,
        zoom: Math.max(map.getZoom(), 3.8),
        duration: 800,
      });
    };

    map.on("click", "live-unclustered-points", handleSelectPointLayer);
    map.on("click", "live-events-raw-circles", handleSelectPointLayer);

    map.on("mousemove", "country-fills", (e: MapLayerMouseEvent) => {
      if (!e.features || e.features.length === 0) return;
      const feature = e.features[0];
      if (hoveredId !== null) {
        map.setFeatureState(
          { source: "countries", id: hoveredId },
          { hover: false }
        );
      }
      hoveredId = feature.id ?? null;
      if (hoveredId !== null) {
        map.setFeatureState(
          { source: "countries", id: hoveredId },
          { hover: true }
        );
      }

      const info = extractCountryProps(
        feature.properties as Record<string, string> | undefined
      );
      if (info) setHoveredCountry(info);
      map.getCanvas().style.cursor = "pointer";
    });

    map.on("mouseleave", "country-fills", () => {
      if (hoveredId !== null) {
        map.setFeatureState(
          { source: "countries", id: hoveredId },
          { hover: false }
        );
      }
      hoveredId = null;
      setHoveredCountry(null);
      map.getCanvas().style.cursor = "";
    });

    map.on("click", "country-fills", (e: MapLayerMouseEvent) => {
      const existingLayers = EVENT_INTERACTIVE_LAYERS.filter((id) =>
        Boolean(map.getLayer(id))
      );
      if (existingLayers.length > 0) {
        const hitEventFeatures = map.queryRenderedFeatures(e.point, {
          layers: existingLayers,
        });
        if (hitEventFeatures.length > 0) return;
      }

      if (!e.features || e.features.length === 0) return;
      const info = extractCountryProps(
        e.features[0].properties as Record<string, string> | undefined
      );
      if (!info) return;
      setSelectedEvent(null);
      setSelectedSimNode(null);
      setSelectedCountry({
        ...info,
        lngLat: [e.lngLat.lng, e.lngLat.lat],
      });
      map.flyTo({
        center: [e.lngLat.lng, e.lngLat.lat],
        zoom: Math.max(map.getZoom(), 3.2),
        duration: 750,
      });
    });

    map.on("load", () => {
      setMapReady(true);
    });

    return () => {
      for (const m of markerInstancesRef.current) m.remove();
      markerInstancesRef.current = [];
      map.remove();
      mapRef.current = null;
      attributionRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Smooth orbital settle transition when cloud veil parts on initial entry
  useEffect(() => {
    if (!mapReady || settleTrigger === 0) return;
    const map = mapRef.current;
    if (!map) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      map.jumpTo({ center: [16, 20], zoom: 2.05 });
      return;
    }

    map.jumpTo({ center: [16, 20], zoom: 2.55 });
    map.flyTo({
      center: [16, 20],
      zoom: 2.05,
      duration: 900,
      essential: true,
    });
  }, [mapReady, settleTrigger]);

  // Apply URL deep links (?country=ISO3 or ?event=ID) once data + map are ready
  useEffect(() => {
    if (!mapReady) return;
    const map = mapRef.current;
    if (!map) return;

    if (initialEventParam && events.length > 0) {
      const target = events.find((e) => e.id === initialEventParam);
      if (target) {
        requestAnimationFrame(() => {
          setSelectedEvent(target);
        });
        if (target.lat !== null && target.lng !== null) {
          map.flyTo({
            center: [target.lng, target.lat],
            zoom: 4,
            duration: 900,
          });
        }
        return;
      }
    }

    if (initialCountryParam && countryByIso3.size > 0) {
      const c = countryByIso3.get(initialCountryParam);
      if (c) {
        requestAnimationFrame(() => {
          setSelectedCountry({
            iso3: c.iso3,
            name: c.name,
            region: c.region,
            subregion: c.subregion ?? undefined,
            lngLat: [c.centroidLng, c.centroidLat],
          });
        });
        map.flyTo({
          center: [c.centroidLng, c.centroidLat],
          zoom: 3.6,
          duration: 900,
        });
      }
    }
  }, [mapReady, initialCountryParam, initialEventParam, events, countryByIso3]);

  // Synchronize WebGL clustered/heatmap/arc layers when nodes or visibility change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncLiveEventMapLayers(map, {
      nodesGeoJson: nodesBundle.featureCollection,
      arcsGeoJson,
      clusterEnabled,
      heatmapEnabled,
      selectedEventId: selectedEvent?.id ?? null,
    });
  }, [
    mapReady,
    nodesBundle.featureCollection,
    arcsGeoJson,
    clusterEnabled,
    heatmapEnabled,
    selectedEvent,
  ]);

  // Render optional simulated preview DOM markers when toggled on
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    for (const m of markerInstancesRef.current) {
      m.remove();
    }
    markerInstancesRef.current = [];

    if (showSimulatedNodes) {
      for (const item of PHASE1_PREVIEW_MARKERS) {
        const el = document.createElement("button");
        el.type = "button";
        el.setAttribute("aria-label", `${item.title} (${item.region})`);
        el.className =
          "group relative flex h-5 w-5 items-center justify-center rounded-full focus:outline-none";

        const ring = document.createElement("span");
        ring.className =
          "absolute h-5 w-5 rounded-full border border-[#D4A359]/80 bg-[#D4A359]/25 transition-transform duration-300 group-hover:scale-125";
        const dot = document.createElement("span");
        dot.className =
          "relative h-2 w-2 rounded-full bg-[#F3D59B] shadow-[0_0_10px_rgba(212,163,89,0.9)]";

        el.appendChild(ring);
        el.appendChild(dot);

        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          setSelectedCountry(null);
          setSelectedEvent(null);
          setSelectedSimNode(item);
          map.flyTo({
            center: item.coordinates,
            zoom: 3.6,
            duration: 900,
          });
        });

        const marker = new Marker({ element: el })
          .setLngLat(item.coordinates)
          .addTo(map);
        markerInstancesRef.current.push(marker);
      }
    }
  }, [mapReady, showSimulatedNodes]);

  const handleThemeChange = (nextTheme: MapThemeId) => {
    setTheme(nextTheme);
    setHoveredCountry(null);
    const map = mapRef.current;
    if (!map) return;

    map.setStyle(getStyleForTheme(nextTheme));

    const meta = MAP_THEME_OPTIONS.find((opt) => opt.id === nextTheme);
    if (meta && attributionRef.current) {
      map.removeControl(attributionRef.current);
      const nextAttr = new AttributionControl({
        compact: true,
        customAttribution: meta.attribution,
      });
      attributionRef.current = nextAttr;
      map.addControl(nextAttr, "bottom-right");
    }
  };

  const handleResetView = () => {
    setSelectedEvent(null);
    setSelectedCountry(null);
    setSelectedSimNode(null);
    mapRef.current?.flyTo({
      center: [16, 20],
      zoom: 2.05,
      duration: 800,
    });
  };

  const selectedCountryEvents = useMemo(() => {
    if (!selectedCountry) return [];
    return events
      .filter((evt) =>
        evt.countries.some((c) => c.iso3 === selectedCountry.iso3)
      )
      .sort((a, b) => b.importanceScore - a.importanceScore);
  }, [selectedCountry, events]);

  const hoveredCountryCount = hoveredCountry
    ? (countryByIso3.get(hoveredCountry.iso3)?.eventCount ?? 0)
    : 0;

  const guidedStops = [
    {
      label: "Persian Gulf energy",
      coords: [55.2, 25.8] as [number, number],
      slug: "persian-gulf-hormuz-energy-corridors",
      depCountry: "IND",
    },
    {
      label: "East Asia chips",
      coords: [122.5, 31.5] as [number, number],
      slug: "east-asia-semiconductor-interdependence",
      depCountry: "CHN",
    },
    {
      label: "Black Sea corridors",
      coords: [32.5, 44.0] as [number, number],
      slug: "black-sea-grain-and-european-security",
      depCountry: "DEU",
    },
    {
      label: "Andean copper",
      coords: [-70.5, -22.0] as [number, number],
      slug: "copper-ores-and-electrification-chains",
      depCountry: "JPN",
    },
  ];

  const [activeStopSlug, setActiveStopSlug] = useState<string | null>(null);
  const activeStop = guidedStops.find((s) => s.slug === activeStopSlug) ?? null;

  return (
    <div className="relative flex min-h-[560px] flex-1 w-full overflow-hidden bg-[#0A2342]">
      {/* Full-bleed MapLibre GL canvas */}
      {mapError ? (
        <div className="flex h-full w-full items-center justify-center p-6 text-center text-xs text-slate-200">
          {mapError}
        </div>
      ) : (
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />
        </div>
      )}

      {/* Top-left sleek translucent controls */}
      <div
        className={`pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-4.5rem)] flex-col gap-2 transition-all duration-700 ease-out sm:left-4 sm:top-4 ${
          entryConcealed
            ? "-translate-y-2 opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        <div
          className={`${
            entryConcealed ? "pointer-events-none" : "pointer-events-auto"
          } inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/50 bg-white/88 px-2.5 py-1.5 text-slate-800 shadow-lg backdrop-blur-xl sm:rounded-full`}
        >
          <label className="inline-flex items-center gap-1.5 pl-1 text-[11px] font-medium text-slate-600">
            <Layers className="h-3.5 w-3.5 text-[#1b5e9e]" aria-hidden="true" />
            <select
              aria-label="Map visual style"
              value={theme}
              onChange={(e) => handleThemeChange(e.target.value as MapThemeId)}
              className="rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-800 transition-colors hover:bg-slate-200/70 focus:outline-none"
            >
              {MAP_THEME_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <span className="hidden h-4 w-px bg-slate-300/70 sm:inline-block" />

          {/* Keyword search */}
          <div className="relative inline-flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3 w-3 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search nodes..."
              aria-label="Search map event nodes"
              className="w-32 rounded-full bg-slate-100/90 py-1 pl-7 pr-6 text-[11px] text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#1b5e9e]/40 sm:w-36"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearchQuery("");
                }}
                aria-label="Clear node search"
                className="absolute right-1.5 rounded-full p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Live event filters */}
          <select
            aria-label="Filter map events by category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as EventCategory | "")
            }
            className="rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 focus:outline-none"
          >
            <option value="">All topics</option>
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter map events by verification tier"
            value={epistemicFilter}
            onChange={(e) =>
              setEpistemicFilter(e.target.value as EpistemicStatus | "")
            }
            className="rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 focus:outline-none"
          >
            <option value="">All confidence</option>
            <option value="verified_fact">Verified telemetry</option>
            <option value="corroborated_report">Corroborated</option>
            <option value="unverified_report">Unverified report</option>
          </select>

          <select
            aria-label="Filter map events by importance priority"
            value={priorityFilter}
            onChange={(e) =>
              setPriorityFilter(e.target.value as "" | "high" | "elevated")
            }
            className="rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 focus:outline-none"
          >
            <option value="">All priority</option>
            <option value="high">High impact (70+)</option>
            <option value="elevated">Elevated+ (45+)</option>
          </select>

          <select
            aria-label="Filter map events by time window"
            value={daysFilter}
            onChange={(e) => setDaysFilter(e.target.value)}
            className="rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-200/70 focus:outline-none"
          >
            <option value="">All time</option>
            <option value="1">Past 24h</option>
            <option value="7">Past 7 days</option>
            <option value="30">Past 30 days</option>
          </select>

          <button
            type="button"
            onClick={() => setClusterEnabled((prev) => !prev)}
            aria-pressed={clusterEnabled}
            title="Toggle smart node clustering"
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
              clusterEnabled
                ? "bg-[#1b5e9e]/12 text-[#1b5e9e]"
                : "bg-slate-100/90 text-slate-600 hover:bg-slate-200/70"
            }`}
          >
            <Network className="h-3 w-3" aria-hidden="true" />
            Clusters
          </button>

          <button
            type="button"
            onClick={() => setHeatmapEnabled((prev) => !prev)}
            aria-pressed={heatmapEnabled}
            title="Toggle signal density heatmap"
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
              heatmapEnabled
                ? "bg-orange-100 text-orange-800"
                : "bg-slate-100/90 text-slate-600 hover:bg-slate-200/70"
            }`}
          >
            <Flame className="h-3 w-3" aria-hidden="true" />
            Heatmap
          </button>

          <select
            aria-label="Fly to featured region"
            value={activeStopSlug ?? ""}
            onChange={(e) => {
              const slug = e.target.value;
              if (!slug) {
                setActiveStopSlug(null);
                return;
              }
              const stop = guidedStops.find((s) => s.slug === slug);
              if (!stop) return;
              setActiveStopSlug(stop.slug);
              setSelectedCountry(null);
              setSelectedEvent(null);
              setSelectedSimNode(null);
              mapRef.current?.flyTo({
                center: stop.coords,
                zoom: 3.4,
                duration: 1400,
                essential: true,
              });
            }}
            className="rounded-full bg-[#0C2136]/90 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[#0C2136] focus:outline-none"
          >
            <option value="">Fly to region...</option>
            {guidedStops.map((stop) => (
              <option key={stop.slug} value={stop.slug}>
                {stop.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setRefreshTick((prev) => prev + 1)}
            title="Refresh live event nodes"
            aria-label="Refresh live event nodes"
            className="inline-flex items-center justify-center rounded-full bg-slate-100/90 p-1.5 text-slate-600 transition-colors hover:bg-slate-200/80 hover:text-slate-900"
          >
            <RefreshCw
              className={`h-3 w-3 ${dataLoading ? "animate-spin text-[#1b5e9e]" : ""}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveStopSlug(null);
              handleResetView();
            }}
            title="Reset to global view"
            aria-label="Reset to global view"
            className="inline-flex items-center justify-center rounded-full bg-slate-100/90 p-1.5 text-slate-600 transition-colors hover:bg-slate-200/80 hover:text-slate-900"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {/* Hovered territory telemetry */}
        <div
          className={`${
            entryConcealed ? "pointer-events-none" : "pointer-events-auto"
          } inline-flex w-fit items-center gap-2 rounded-full border border-white/50 bg-white/85 px-3.5 py-1 text-slate-800 shadow-sm backdrop-blur-xl`}
        >
          <Compass className="h-3.5 w-3.5 text-[#1b5e9e]" aria-hidden="true" />
          {hoveredCountry ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-slate-900">
                {hoveredCountry.name}
              </span>
              <span className="text-[11px] text-[#1b5e9e]">
                {hoveredCountry.iso3}
              </span>
              {hoveredCountry.subregion ? (
                <span className="hidden text-slate-500 sm:inline">
                  · {hoveredCountry.subregion}
                </span>
              ) : null}
              {hoveredCountryCount > 0 ? (
                <span className="text-emerald-700">
                  · {hoveredCountryCount} events
                </span>
              ) : null}
            </div>
          ) : (
            <span className="text-[11px] text-slate-600">
              Drag globe continuously · Click any territory to inspect
            </span>
          )}
        </div>
      </div>

      {/* Right-side floating Country Intelligence Drawer */}
      {selectedCountry ? (
        <aside
          aria-label="Country intelligence panel"
          className="kosmos-drawer-in pointer-events-auto absolute right-3 top-28 z-20 flex max-h-[calc(100%-8.5rem)] w-[calc(100%-1.5rem)] flex-col rounded-2xl border border-white/70 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-xl sm:right-4 sm:w-88"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-xl font-normal text-slate-900">
                  {selectedCountry.name}
                </h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-[#1b5e9e]">
                  {selectedCountry.iso3}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {[selectedCountry.region, selectedCountry.subregion]
                  .filter(Boolean)
                  .join(" · ") || "Sovereign territory"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCountry(null)}
              aria-label="Close country drawer"
              className="rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Linked event reports</span>
              <span>{selectedCountryEvents.length} shown</span>
            </div>

            {selectedCountryEvents.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
                No recent news reports link to {selectedCountry.name} yet.
                Explore its{" "}
                <Link
                  href={`/dependencies?country=${selectedCountry.iso3}`}
                  className="font-medium text-[#1b5e9e] underline"
                >
                  trade &amp; energy flows
                </Link>{" "}
                or{" "}
                <Link
                  href={`/powermap?country=${selectedCountry.iso3}`}
                  className="font-medium text-[#147463] underline"
                >
                  treaties &amp; alliances
                </Link>
                .
              </div>
            ) : (
              selectedCountryEvents.slice(0, 8).map((evt) => {
                const src = evt.sources[0];
                const catMeta = getCategoryMeta(evt.category);
                const impMeta = getImportanceMeta(evt.importanceScore);
                return (
                  <div
                    key={evt.id}
                    className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 transition-colors hover:bg-slate-50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: catMeta.colorHex }}
                          title={catMeta.label}
                        />
                        <EpistemicBadge status={evt.epistemicStatus} />
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${impMeta.badgeClass}`}
                        >
                          {impMeta.label} · {evt.importanceScore}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {formatUtcShort(evt.occurredAt)}
                      </span>
                    </div>
                    <p className="text-xs font-medium leading-snug text-slate-800">
                      {evt.title}
                    </p>
                    {src ? (
                      <SourceAttribution
                        sourceName={src.publisherDomain || src.sourceName}
                        url={src.originalUrl}
                      />
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3">
            <Link
              href={`/tracker?country=${selectedCountry.iso3}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1b5e9e] hover:underline"
            >
              News feed ({selectedCountry.iso3})
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
            <Link
              href={`/dependencies?country=${selectedCountry.iso3}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#147463] hover:underline"
            >
              Trade &amp; energy
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </aside>
      ) : null}

      {/* Bottom floating telemetry, active story/event card & optional module dock */}
      <div
        className={`pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-col items-start gap-2.5 transition-all duration-700 ease-out sm:bottom-4 sm:left-4 sm:right-14 ${
          entryConcealed
            ? "translate-y-2 opacity-0"
            : "translate-y-0 opacity-100"
        }`}
      >
        {activeStop ? (
          <div className="kosmos-card-pop pointer-events-auto flex w-full max-w-lg flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/95 px-4 py-3 text-slate-900 shadow-2xl backdrop-blur-xl">
            <div>
              <span className="text-[11px] text-[#1b5e9e]">
                Regional briefing spotlight
              </span>
              <h3 className="font-serif text-base font-normal text-slate-900">
                {activeStop.label}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/explained/${activeStop.slug}`}
                className="rounded-full bg-[#0C2136] px-3 py-1.5 text-xs font-medium text-white transition-transform hover:-translate-y-0.5"
              >
                Read briefing
              </Link>
              <Link
                href={`/dependencies?country=${activeStop.depCountry}`}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Trade flows
              </Link>
              <button
                type="button"
                onClick={() => setActiveStopSlug(null)}
                aria-label="Close regional spotlight"
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {selectedEvent ? (
          <div className="kosmos-card-pop pointer-events-auto w-full max-w-xl rounded-2xl border border-white/70 bg-white/95 p-4 text-slate-900 shadow-2xl backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-900">
                  {selectedEvent.title}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${getCategoryMeta(selectedEvent.category).badgeClass}`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: getCategoryMeta(selectedEvent.category)
                        .colorHex,
                    }}
                  />
                  {getCategoryMeta(selectedEvent.category).label}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums ${getImportanceMeta(selectedEvent.importanceScore).badgeClass}`}
                >
                  {getImportanceMeta(selectedEvent.importanceScore).label} ·{" "}
                  {selectedEvent.importanceScore}/100
                </span>
                <EpistemicBadge status={selectedEvent.epistemicStatus} />
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Close event details"
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {selectedEvent.summary
                .replace(/&nbsp;/gi, " ")
                .replace(/\u00a0/g, " ")
                .replace(
                  selectedEvent.locationName
                    ? new RegExp(
                        `\\s*\\(${selectedEvent.locationName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)\\s*$`
                      )
                    : /(?!)/,
                  ""
                )}
            </p>
            {selectedEvent.countries.length > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {selectedEvent.countries.map((c) => (
                  <button
                    key={`${c.iso3}-${c.role}`}
                    type="button"
                    onClick={() => {
                      const info = countryByIso3.get(c.iso3);
                      if (!info) return;
                      setSelectedEvent(null);
                      setSelectedCountry({
                        iso3: info.iso3,
                        name: info.name,
                        region: info.region,
                        subregion: info.subregion ?? undefined,
                        lngLat: [info.centroidLng, info.centroidLat],
                      });
                      mapRef.current?.flyTo({
                        center: [info.centroidLng, info.centroidLat],
                        zoom: 3.4,
                        duration: 750,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-[#1b5e9e] transition-colors hover:bg-sky-100"
                  >
                    <span>{c.name}</span>
                    <span className="text-[10px] text-sky-600">{c.iso3}</span>
                  </button>
                ))}
                {arcsGeoJson.features.some(
                  (f) => f.properties?.kind === "arc"
                ) ? (
                  <span className="text-[10px] text-sky-700">
                    · Actor arcs highlighted
                  </span>
                ) : null}
              </div>
            ) : null}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatUtcShort(selectedEvent.occurredAt)}
                </span>
                {selectedEvent.locationName || selectedEvent.countries[0] ? (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <MapPin className="h-3 w-3 text-[#1b5e9e]" aria-hidden="true" />
                    {selectedEvent.locationPrecision === "country" &&
                    selectedEvent.locationName
                      ? `National — ${selectedEvent.locationName}`
                      : (selectedEvent.locationName ??
                        selectedEvent.countries.map((c) => c.name).join(", "))}
                    {selectedEvent.locationPrecision === "country" ? (
                      <span className="text-[10px] text-slate-400">
                        (country-level)
                      </span>
                    ) : selectedEvent.locationPrecision === "region" ? (
                      <span className="text-[10px] text-slate-400">
                        (state/region)
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </div>
              {selectedEvent.sources[0] ? (
                <SourceAttribution
                  sourceName={
                    selectedEvent.sources[0].publisherDomain ||
                    selectedEvent.sources[0].sourceName
                  }
                  url={selectedEvent.sources[0].originalUrl}
                />
              ) : null}
            </div>
          </div>
        ) : null}

        {selectedSimNode ? (
          <div className="kosmos-card-pop pointer-events-auto w-full max-w-xl rounded-2xl border border-amber-200 bg-white/95 p-4 text-slate-900 shadow-2xl backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-900">
                  {selectedSimNode.title}
                </span>
                <EpistemicBadge status={selectedSimNode.epistemicStatus} />
              </div>
              <button
                type="button"
                onClick={() => setSelectedSimNode(null)}
                aria-label="Close marker details"
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {selectedSimNode.note}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
              <span>
                {selectedSimNode.region} ·{" "}
                {selectedSimNode.coordinates[1].toFixed(2)}°N,{" "}
                {selectedSimNode.coordinates[0].toFixed(2)}°E
              </span>
              <span className="font-medium text-amber-700">
                {selectedSimNode.sourceLabel}
              </span>
            </div>
          </div>
        ) : null}

        {/* Floating status pill strip */}
        <div
          className={`${
            entryConcealed ? "pointer-events-none" : "pointer-events-auto"
          } flex max-w-full flex-wrap items-center gap-1 rounded-2xl border border-white/50 bg-white/85 px-2 py-1.5 text-slate-800 shadow-lg backdrop-blur-xl sm:gap-1.5 sm:rounded-full sm:px-2.5`}
        >
          <div className="inline-flex items-center gap-1.5 px-1.5 text-xs text-slate-700 sm:gap-2 sm:px-2">
            <Radio
              className={`h-3.5 w-3.5 shrink-0 ${
                totalEvents > 0 ? "text-emerald-600" : "text-slate-400"
              }`}
              aria-hidden="true"
            />
            <span>
              {dataLoading
                ? "Syncing live nodes..."
                : events.length < totalEvents
                  ? `${events.length} of ${totalEvents} nodes`
                  : `${totalEvents} live nodes`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowIndexLegend((prev) => !prev);
              setShowModuleDock(false);
            }}
            aria-expanded={showIndexLegend}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all duration-200 sm:px-3 ${
              showIndexLegend
                ? "bg-[#0C2136] text-white"
                : "bg-slate-100/90 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-[#F87171]" />
            Color &amp; index
          </button>

          <button
            type="button"
            onClick={() => {
              setShowModuleDock((prev) => !prev);
              setShowIndexLegend(false);
            }}
            className={`rounded-full px-2.5 py-1 text-xs font-medium transition-all duration-200 sm:px-3 ${
              showModuleDock
                ? "bg-[#0C2136] text-white"
                : "bg-slate-100/90 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {showModuleDock ? "Hide modules" : "Modules"}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSimulatedNodes((prev) => !prev);
              setSelectedSimNode(null);
            }}
            aria-pressed={showSimulatedNodes}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors sm:px-3 ${
              showSimulatedNodes
                ? "bg-amber-100 text-amber-900"
                : "bg-slate-100/90 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <FlaskConical className="h-3 w-3 shrink-0" aria-hidden="true" />
            Demo pins
          </button>

          {onReplayIntro ? (
            <button
              type="button"
              onClick={() => {
                setShowModuleDock(false);
                setActiveStopSlug(null);
                setSelectedCountry(null);
                setSelectedEvent(null);
                setSelectedSimNode(null);
                onReplayIntro();
              }}
              title="Replay 3D Earth entry"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200 sm:px-3"
            >
              <Globe2 className="h-3 w-3 shrink-0 text-[#1b5e9e]" aria-hidden="true" />
              <span>Earth entry</span>
            </button>
          ) : (
            <Link
              href="/?intro=replay"
              title="Replay 3D Earth entry"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200 sm:px-3"
            >
              <Globe2 className="h-3 w-3 shrink-0 text-[#1b5e9e]" aria-hidden="true" />
              <span>Earth entry</span>
            </Link>
          )}

          {showSimulatedNodes
            ? PHASE1_PREVIEW_MARKERS.map((item) => {
                const active = selectedSimNode?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedCountry(null);
                      setSelectedEvent(null);
                      setSelectedSimNode(item);
                      mapRef.current?.flyTo({
                        center: item.coordinates,
                        zoom: 3.6,
                        duration: 1000,
                      });
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? "bg-amber-500 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                    {item.region}
                  </button>
                );
              })
            : null}
        </div>

        {showIndexLegend ? (
          <div
            role="region"
            aria-label="Map color roles and importance index"
            className="kosmos-card-pop pointer-events-auto w-full max-w-3xl rounded-2xl border border-white/60 bg-white/95 p-3.5 text-slate-800 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <h3 className="text-xs font-medium text-slate-900">
                  Color roles &amp; importance index
                </h3>
                <p className="text-[11px] text-slate-500">
                  Color shows topic role (click to filter) · Dot size &amp; gold
                  ring show importance score (10–99)
                </p>
              </div>
              {categoryFilter || priorityFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter("");
                    setPriorityFilter("");
                  }}
                  className="text-[11px] font-medium text-[#1b5e9e] hover:underline"
                >
                  Reset filters
                </button>
              ) : null}
            </div>

            <div className="mt-2.5 grid gap-1.5 sm:grid-cols-3">
              {EVENT_CATEGORIES.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setCategoryFilter((prev) =>
                        prev === cat.id ? "" : cat.id
                      )
                    }
                    className={`flex items-start gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                      active
                        ? "border-[#1b5e9e] bg-sky-50/90"
                        : "border-slate-100 bg-slate-50/70 hover:bg-slate-100/80"
                    }`}
                  >
                    <span
                      className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                      style={{ backgroundColor: cat.colorHex }}
                    />
                    <span className="min-w-0">
                      <span className="block text-[11px] font-medium text-slate-900">
                        {cat.label}
                      </span>
                      <span className="block text-[10px] leading-snug text-slate-500">
                        {cat.roleSummary}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
              <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                Importance tier
              </span>
              {IMPORTANCE_TIERS.map((tier) => {
                const filterVal =
                  tier.id === "high"
                    ? "high"
                    : tier.id === "elevated"
                      ? "elevated"
                      : "";
                const active = filterVal !== "" && priorityFilter === filterVal;
                const dotSizeClass =
                  tier.id === "high"
                    ? "h-3 w-3 ring-2 ring-amber-300"
                    : tier.id === "elevated"
                      ? "h-2.5 w-2.5"
                      : "h-2 w-2 opacity-75";
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() =>
                      setPriorityFilter((prev) =>
                        prev === filterVal ? "" : filterVal
                      )
                    }
                    title={tier.summary}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                      active
                        ? "border-[#1b5e9e] bg-sky-50 text-[#1b5e9e]"
                        : "border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span
                      className={`rounded-full ${dotSizeClass}`}
                      style={{ backgroundColor: tier.dotColor }}
                    />
                    <span className="font-medium">{tier.label}</span>
                    <span className="text-[10px] text-slate-400">
                      {tier.id === "high"
                        ? "70–99"
                        : tier.id === "elevated"
                          ? "45–69"
                          : "10–44"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {showModuleDock ? (
          <div className="kosmos-card-pop pointer-events-auto grid w-full max-w-4xl gap-2 rounded-2xl border border-white/60 bg-white/92 p-2.5 text-slate-800 shadow-2xl backdrop-blur-xl sm:grid-cols-4">
            <Link
              href="/dependencies"
              className="group rounded-xl bg-slate-50/80 px-3.5 py-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:bg-sky-50"
            >
              <div className="text-xs font-medium text-slate-900 group-hover:text-[#1b5e9e]">
                Trade &amp; energy
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Oil, gas, chips &amp; supply chains
              </div>
            </Link>
            <Link
              href="/powermap"
              className="group rounded-xl bg-slate-50/80 px-3.5 py-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:bg-emerald-50"
            >
              <div className="text-xs font-medium text-slate-900 group-hover:text-[#147463]">
                Alliances &amp; treaties
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                NATO, BRICS+, pacts &amp; capacity
              </div>
            </Link>
            <Link
              href="/explained"
              className="group rounded-xl bg-slate-50/80 px-3.5 py-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:bg-amber-50"
            >
              <div className="text-xs font-medium text-slate-900 group-hover:text-[#b85c2d]">
                World explained
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Verified facts vs. analysis
              </div>
            </Link>
            <Link
              href="/tracker"
              className="group rounded-xl bg-slate-50/80 px-3.5 py-2.5 transition-all duration-200 hover:-translate-y-0.5 hover:bg-slate-100"
            >
              <div className="text-xs font-medium text-slate-900 group-hover:text-[#1b5e9e]">
                Live news feed
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Chronological global reports
              </div>
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
