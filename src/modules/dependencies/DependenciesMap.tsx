"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import { Anchor, ArrowUpRight, Layers, Compass, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MARITIME_CHOKEPOINTS,
  type MaritimeChokepointRef,
} from "@/lib/data/dependency-commodities";
import { buildAntimeridianSafeArc } from "@/lib/geo/arcs";
import {
  COUNTRY_FILL_COLOR_EXPRESSION,
  MAP_THEME_OPTIONS,
  OPENFREEMAP_DARK_STYLE_URL,
  PHYSICAL_TERRAIN_STYLE,
  TACTICAL_CHARCOAL_STYLE,
  type MapThemeId,
} from "@/lib/geo/map-styles";
import type {
  CountryNodeDto,
  DependencyFlowDto,
} from "@/lib/queries/dependencies-dto";

interface DependenciesMapProps {
  focusCountry: CountryNodeDto | null;
  flows: DependencyFlowDto[];
  direction: "imports" | "exports";
  showChokepoints: boolean;
  selectedFlowId: string | null;
  selectedChokepoint: MaritimeChokepointRef | null;
  onSelectFlow: (flow: DependencyFlowDto | null) => void;
  onSelectChokepoint: (cp: MaritimeChokepointRef | null) => void;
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

function buildArcGeoJson(
  focusCountry: CountryNodeDto | null,
  flows: DependencyFlowDto[],
  selectedFlowId: string | null,
  direction: "imports" | "exports"
): GeoJSON.FeatureCollection {
  if (
    !focusCountry ||
    focusCountry.lat === null ||
    focusCountry.lng === null
  ) {
    return { type: "FeatureCollection", features: [] };
  }

  const focusCoords: [number, number] = [focusCountry.lng, focusCountry.lat];
  const features: GeoJSON.Feature[] = [];

  for (const flow of flows) {
    if (flow.partnerLat === null || flow.partnerLng === null) continue;
    const partnerCoords: [number, number] = [flow.partnerLng, flow.partnerLat];
    const start = direction === "imports" ? partnerCoords : focusCoords;
    const end = direction === "imports" ? focusCoords : partnerCoords;

    features.push({
      type: "Feature",
      id: flow.id,
      properties: {
        flowId: flow.id,
        partnerIso3: flow.partnerIso3,
        partnerName: flow.partnerName,
        sharePct: flow.sharePct,
        metricValue: flow.metricValue,
        selected: flow.id === selectedFlowId,
        direction,
      },
      geometry: buildAntimeridianSafeArc(start, end),
    });
  }

  return { type: "FeatureCollection", features };
}

function buildNodeGeoJson(
  focusCountry: CountryNodeDto | null,
  flows: DependencyFlowDto[],
  selectedFlowId: string | null
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];

  if (focusCountry && focusCountry.lat !== null && focusCountry.lng !== null) {
    features.push({
      type: "Feature",
      properties: {
        role: "focus",
        iso3: focusCountry.iso3,
        name: focusCountry.name,
        sharePct: 100,
        selected: true,
      },
      geometry: {
        type: "Point",
        coordinates: [focusCountry.lng, focusCountry.lat],
      },
    });
  }

  for (const flow of flows) {
    if (flow.partnerLat === null || flow.partnerLng === null) continue;
    features.push({
      type: "Feature",
      properties: {
        role: "partner",
        flowId: flow.id,
        iso3: flow.partnerIso3,
        name: flow.partnerName,
        sharePct: flow.sharePct,
        selected: flow.id === selectedFlowId,
      },
      geometry: {
        type: "Point",
        coordinates: [flow.partnerLng, flow.partnerLat],
      },
    });
  }

  return { type: "FeatureCollection", features };
}

function ensureDependencyLayers(
  map: MapLibreMap,
  arcsData: GeoJSON.FeatureCollection,
  nodesData: GeoJSON.FeatureCollection
) {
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
          "fill-opacity": 0.44,
        },
      },
      firstSymbolLayerId
    );
  }

  if (!map.getLayer("country-outlines")) {
    map.addLayer(
      {
        id: "country-outlines",
        type: "line",
        source: "countries",
        paint: {
          "line-color": "rgba(148, 163, 184, 0.22)",
          "line-width": 0.6,
        },
      },
      firstSymbolLayerId
    );
  }

  const existingArcSource = map.getSource("dependency-arcs") as
    | { setData: (data: GeoJSON.FeatureCollection) => void }
    | undefined;
  if (existingArcSource) {
    existingArcSource.setData(arcsData);
  } else {
    map.addSource("dependency-arcs", {
      type: "geojson",
      data: arcsData,
    });
  }

  const existingNodeSource = map.getSource("dependency-nodes") as
    | { setData: (data: GeoJSON.FeatureCollection) => void }
    | undefined;
  if (existingNodeSource) {
    existingNodeSource.setData(nodesData);
  } else {
    map.addSource("dependency-nodes", {
      type: "geojson",
      data: nodesData,
    });
  }

  if (!map.getLayer("dependency-arcs-glow")) {
    map.addLayer({
      id: "dependency-arcs-glow",
      type: "line",
      source: "dependency-arcs",
      layout: {
        "line-cap": "round",
        "line-join": "round",
      },
      paint: {
        "line-color": [
          "case",
          ["==", ["get", "direction"], "exports"],
          "#38BDF8",
          "#D4A359",
        ],
        "line-opacity": [
          "case",
          ["boolean", ["get", "selected"], false],
          0.42,
          0.16,
        ],
        "line-width": [
          "interpolate",
          ["linear"],
          ["get", "sharePct"],
          0,
          4,
          60,
          12,
        ],
      },
    });
  }

  if (!map.getLayer("dependency-arcs-line")) {
    map.addLayer({
      id: "dependency-arcs-line",
      type: "line",
      source: "dependency-arcs",
      layout: {
        "line-cap": "round",
        "line-join": "round",
      },
      paint: {
        "line-color": [
          "case",
          ["boolean", ["get", "selected"], false],
          "#F8FAFC",
          ["==", ["get", "direction"], "exports"],
          "#7DD3FC",
          "#E5BD7E",
        ],
        "line-opacity": [
          "case",
          ["boolean", ["get", "selected"], false],
          0.98,
          0.78,
        ],
        "line-width": [
          "case",
          ["boolean", ["get", "selected"], false],
          3.4,
          ["interpolate", ["linear"], ["get", "sharePct"], 0, 1.3, 60, 4.4],
        ],
      },
    });
  }

  if (!map.getLayer("dependency-nodes-circle")) {
    map.addLayer({
      id: "dependency-nodes-circle",
      type: "circle",
      source: "dependency-nodes",
      paint: {
        "circle-radius": [
          "case",
          ["==", ["get", "role"], "focus"],
          7.5,
          ["boolean", ["get", "selected"], false],
          6.5,
          4.5,
        ],
        "circle-color": [
          "case",
          ["==", ["get", "role"], "focus"],
          "#F8FAFC",
          ["boolean", ["get", "selected"], false],
          "#FDE68A",
          "#D4A359",
        ],
        "circle-stroke-color": "#070B14",
        "circle-stroke-width": 1.6,
      },
    });
  }
}

export function DependenciesMap({
  focusCountry,
  flows,
  direction,
  showChokepoints,
  selectedFlowId,
  selectedChokepoint,
  onSelectFlow,
  onSelectChokepoint,
}: DependenciesMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const attributionRef = useRef<AttributionControl | null>(null);
  const chokepointMarkersRef = useRef<Marker[]>([]);

  const [theme, setTheme] = useState<MapThemeId>("physical-terrain");
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  const flowsRef = useRef(flows);
  const onSelectFlowRef = useRef(onSelectFlow);

  const arcsData = useMemo(
    () => buildArcGeoJson(focusCountry, flows, selectedFlowId, direction),
    [focusCountry, flows, selectedFlowId, direction]
  );

  const nodesData = useMemo(
    () => buildNodeGeoJson(focusCountry, flows, selectedFlowId),
    [focusCountry, flows, selectedFlowId]
  );

  const arcsRef = useRef(arcsData);
  const nodesRef = useRef(nodesData);

  useEffect(() => {
    flowsRef.current = flows;
    onSelectFlowRef.current = onSelectFlow;
    arcsRef.current = arcsData;
    nodesRef.current = nodesData;
  }, [flows, onSelectFlow, arcsData, nodesData]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let map: MapLibreMap;
    try {
      setWorkerUrl("/workers/maplibre-gl-worker.mjs");
      map = new MapLibreMap({
        container: containerRef.current,
        style: getStyleForTheme("physical-terrain"),
        center: [12, 22],
        zoom: 1.55,
        minZoom: 1.1,
        maxZoom: 7.5,
        attributionControl: false,
        renderWorldCopies: true,
      });
    } catch {
      requestAnimationFrame(() => {
        setMapError(
          "Interactive WebGL corridor map could not initialize in this browser context."
        );
      });
      return;
    }

    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");

    const attr = new AttributionControl({
      compact: true,
      customAttribution: MAP_THEME_OPTIONS[0].attribution,
    });
    attributionRef.current = attr;
    map.addControl(attr, "bottom-right");

    map.on("style.load", () => {
      ensureDependencyLayers(map, arcsRef.current, nodesRef.current);
    });

    map.on("load", () => {
      ensureDependencyLayers(map, arcsRef.current, nodesRef.current);
      setMapReady(true);
    });

    const handleFlowHover = (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) return;
      const props = feature.properties as Record<string, unknown> | undefined;
      const partnerName = String(props?.partnerName ?? props?.name ?? "");
      const share = props?.sharePct;
      if (partnerName) {
        setHoveredLabel(
          share !== undefined && props?.role !== "focus"
            ? `${partnerName} · ${share}% of tracked corridor`
            : `${partnerName} (Focus)`
        );
      }
      map.getCanvas().style.cursor = "pointer";
    };

    const handleFlowLeave = () => {
      setHoveredLabel(null);
      map.getCanvas().style.cursor = "";
    };

    const handleFlowClick = (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      const flowId = feature?.properties?.flowId as string | undefined;
      if (!flowId) return;
      const matched = flowsRef.current.find((f) => f.id === flowId);
      if (matched) {
        onSelectFlowRef.current(matched);
      }
    };

    map.on("mousemove", "dependency-arcs-line", handleFlowHover);
    map.on("mouseleave", "dependency-arcs-line", handleFlowLeave);
    map.on("click", "dependency-arcs-line", handleFlowClick);
    map.on("mousemove", "dependency-nodes-circle", handleFlowHover);
    map.on("mouseleave", "dependency-nodes-circle", handleFlowLeave);
    map.on("click", "dependency-nodes-circle", handleFlowClick);

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      for (const m of chokepointMarkersRef.current) m.remove();
      chokepointMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync GeoJSON sources when active country, commodity, or selection changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!map.isStyleLoaded()) return;
    ensureDependencyLayers(map, arcsData, nodesData);
  }, [mapReady, arcsData, nodesData]);

  // Gently recenter when focusCountry changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusCountry) return;
    if (focusCountry.lat === null || focusCountry.lng === null) return;

    map.easeTo({
      center: [focusCountry.lng, focusCountry.lat],
      zoom: 1.65,
      duration: 750,
    });
  }, [mapReady, focusCountry]);

  // Render toggleable reference maritime chokepoint markers
  useEffect(() => {
    const map = mapRef.current;
    for (const marker of chokepointMarkersRef.current) {
      marker.remove();
    }
    chokepointMarkersRef.current = [];

    if (!map || !mapReady || !showChokepoints) return;

    for (const cp of MARITIME_CHOKEPOINTS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.title = `${cp.name} (${cp.corridor})`;
      btn.setAttribute("aria-label", `Inspect ${cp.name}`);
      const isSelected = selectedChokepoint?.id === cp.id;
      btn.className = `flex h-6 w-6 items-center justify-center rounded-sm border transition-transform hover:scale-110 ${
        isSelected
          ? "border-amber-300 bg-amber-400/30 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.45)]"
          : "border-amber-400/50 bg-[#0B1120]/90 text-amber-300"
      }`;
      btn.innerHTML = `<span style="font-size:11px;line-height:1;">⚓</span>`;

      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        onSelectChokepoint(cp);
      });

      const marker = new Marker({ element: btn, anchor: "center" })
        .setLngLat(cp.coordinates)
        .addTo(map);
      chokepointMarkersRef.current.push(marker);
    }
  }, [mapReady, showChokepoints, selectedChokepoint, onSelectChokepoint]);

  function handleThemeChange(nextTheme: MapThemeId) {
    setTheme(nextTheme);
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(getStyleForTheme(nextTheme));
  }

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-[#0A2342] shadow-md lg:h-[560px]">
      {mapError ? (
        <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-300">
          {mapError}
        </div>
      ) : (
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />
        </div>
      )}

      {/* Top-left map theme & hover pill */}
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-white/60 bg-white/90 px-2 py-1 text-slate-800 shadow-lg backdrop-blur-xl">
          <Layers className="ml-1 h-3.5 w-3.5 text-[#1b5e9e]" />
          {(["physical-terrain", "dark-vector", "tactical-charcoal"] as MapThemeId[]).map((id) => {
            const opt = MAP_THEME_OPTIONS.find((o) => o.id === id);
            if (!opt) return null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleThemeChange(id)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all duration-200 ${
                  theme === id
                    ? "bg-[#0C2136] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {hoveredLabel ? (
          <div className="kosmos-card-pop rounded-full border border-white/60 bg-white/92 px-3 py-1 text-[11px] font-medium text-slate-800 shadow-md backdrop-blur-xl">
            {hoveredLabel}
          </div>
        ) : null}
      </div>

      {/* Bottom-left corridor legend + selected chokepoint drawer */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex max-w-sm flex-col gap-2">
        {selectedChokepoint ? (
          <div className="kosmos-card-pop pointer-events-auto rounded-2xl border border-amber-200 bg-white/95 p-4 text-slate-900 shadow-2xl backdrop-blur-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                <Anchor className="h-3.5 w-3.5" />
                Maritime transit chokepoint
              </div>
              <button
                type="button"
                onClick={() => onSelectChokepoint(null)}
                aria-label="Close chokepoint card"
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <h4 className="mt-1 font-serif text-base font-normal text-slate-900">
              {selectedChokepoint.name}
            </h4>
            <p className="text-[11px] text-slate-500">
              {selectedChokepoint.corridor}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              {selectedChokepoint.significance}
            </p>
            <a
              href={selectedChokepoint.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#1b5e9e] hover:underline"
            >
              {selectedChokepoint.sourceLabel}
              <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>
        ) : null}

        <div className="inline-flex flex-wrap items-center gap-3 rounded-full border border-white/60 bg-white/90 px-3.5 py-1.5 text-[11px] text-slate-700 shadow-lg backdrop-blur-xl">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-0.5 w-4 rounded-full ${
                direction === "imports" ? "bg-[#E5BD7E]" : "bg-[#7DD3FC]"
              }`}
            />
            {direction === "imports" ? "Inbound supply" : "Outbound export"}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Compass className="h-3 w-3" />
            Width shows share
          </span>
          {showChokepoints ? (
            <span className="inline-flex items-center gap-1 text-amber-700">
              ⚓ Chokepoints
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
