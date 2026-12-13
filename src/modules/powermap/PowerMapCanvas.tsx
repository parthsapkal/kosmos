"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  AttributionControl,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type DataDrivenPropertyValueSpecification,
  type ExpressionSpecification,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import { Layers, Shield } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MultilateralBlocSpec } from "@/lib/data/powermap-blocs";
import { buildAntimeridianSafeArc } from "@/lib/geo/arcs";
import {
  COUNTRY_FILL_COLOR_EXPRESSION,
  MAP_THEME_OPTIONS,
  OPENFREEMAP_DARK_STYLE_URL,
  PHYSICAL_TERRAIN_STYLE,
  TACTICAL_CHARCOAL_STYLE,
  type MapThemeId,
} from "@/lib/geo/map-styles";
import type { CountryNodeDto } from "@/lib/queries/dependencies-dto";
import type {
  PowerMapDomain,
  PowerMapRelationDto,
} from "@/lib/queries/powermap-dto";

interface PowerMapCanvasProps {
  focusCountry: CountryNodeDto | null;
  activeBloc: MultilateralBlocSpec | null;
  relations: PowerMapRelationDto[];
  selectedRelationId: string | null;
  onSelectRelation: (rel: PowerMapRelationDto | null) => void;
}

const DOMAIN_COLORS: Record<PowerMapDomain, string> = {
  alliance: "#34D399",
  treaty: "#38BDF8",
  diplomatic: "#D4A359",
  sanction: "#FB7185",
};

const EFFECTIVE_ISO3_EXPR: ExpressionSpecification = [
  "case",
  ["all", ["has", "ISO_A3"], ["!=", ["get", "ISO_A3"], "-99"]],
  ["get", "ISO_A3"],
  ["all", ["has", "ISO_A3_EH"], ["!=", ["get", "ISO_A3_EH"], "-99"]],
  ["get", "ISO_A3_EH"],
  ["get", "ADM0_A3"],
];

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

function buildRelationArcs(
  relations: PowerMapRelationDto[],
  selectedRelationId: string | null
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];

  for (const rel of relations) {
    if (
      rel.sourceLat === null ||
      rel.sourceLng === null ||
      rel.targetLat === null ||
      rel.targetLng === null
    ) {
      continue;
    }

    features.push({
      type: "Feature",
      id: rel.id,
      properties: {
        relationId: rel.id,
        domain: rel.domain,
        color: DOMAIN_COLORS[rel.domain],
        label: `${rel.sourceName} ↔ ${rel.targetName}`,
        relationshipType: rel.relationshipType,
        selected: rel.id === selectedRelationId,
      },
      geometry: buildAntimeridianSafeArc(
        [rel.sourceLng, rel.sourceLat],
        [rel.targetLng, rel.targetLat]
      ),
    });
  }

  return { type: "FeatureCollection", features };
}

function buildRelationNodes(
  focusCountry: CountryNodeDto | null,
  relations: PowerMapRelationDto[],
  activeBloc: MultilateralBlocSpec | null,
  selectedRelationId: string | null
): GeoJSON.FeatureCollection {
  const seen = new Set<string>();
  const features: GeoJSON.Feature[] = [];

  if (
    !activeBloc &&
    focusCountry &&
    focusCountry.lat !== null &&
    focusCountry.lng !== null
  ) {
    seen.add(focusCountry.iso3);
    features.push({
      type: "Feature",
      properties: {
        iso3: focusCountry.iso3,
        name: focusCountry.name,
        role: "focus",
        color: "#F8FAFC",
      },
      geometry: {
        type: "Point",
        coordinates: [focusCountry.lng, focusCountry.lat],
      },
    });
  }

  for (const rel of relations) {
    const selected = rel.id === selectedRelationId;
    const endpoints: Array<{
      iso3: string;
      name: string;
      lat: number | null;
      lng: number | null;
    }> = [
      {
        iso3: rel.sourceIso3,
        name: rel.sourceName,
        lat: rel.sourceLat,
        lng: rel.sourceLng,
      },
      {
        iso3: rel.targetIso3,
        name: rel.targetName,
        lat: rel.targetLat,
        lng: rel.targetLng,
      },
    ];

    for (const pt of endpoints) {
      if (seen.has(pt.iso3) || pt.lat === null || pt.lng === null) continue;
      seen.add(pt.iso3);
      features.push({
        type: "Feature",
        properties: {
          iso3: pt.iso3,
          name: pt.name,
          relationId: rel.id,
          role: selected ? "selected" : "partner",
          color: DOMAIN_COLORS[rel.domain],
        },
        geometry: {
          type: "Point",
          coordinates: [pt.lng, pt.lat],
        },
      });
    }
  }

  return { type: "FeatureCollection", features };
}

function ensurePowerMapLayers(
  map: MapLibreMap,
  arcsData: GeoJSON.FeatureCollection,
  nodesData: GeoJSON.FeatureCollection,
  highlightedIso3s: string[],
  focusIso3: string | null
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

  const fillColorExpr: ExpressionSpecification =
    highlightedIso3s.length > 0
      ? [
          "case",
          ["in", EFFECTIVE_ISO3_EXPR, ["literal", highlightedIso3s]],
          "#1B4D46",
          COUNTRY_FILL_COLOR_EXPRESSION,
        ]
      : focusIso3
        ? [
            "case",
            ["==", EFFECTIVE_ISO3_EXPR, focusIso3],
            "#3A3320",
            COUNTRY_FILL_COLOR_EXPRESSION,
          ]
        : COUNTRY_FILL_COLOR_EXPRESSION;

  const fillOpacityExpr: DataDrivenPropertyValueSpecification<number> =
    highlightedIso3s.length > 0
      ? [
          "case",
          ["in", EFFECTIVE_ISO3_EXPR, ["literal", highlightedIso3s]],
          0.56,
          0.14,
        ]
      : 0.16;

  if (!map.getLayer("country-fills")) {
    map.addLayer(
      {
        id: "country-fills",
        type: "fill",
        source: "countries",
        paint: {
          "fill-color": fillColorExpr,
          "fill-opacity": fillOpacityExpr,
        },
      },
      firstSymbolLayerId
    );
  } else {
    map.setPaintProperty("country-fills", "fill-color", fillColorExpr);
    map.setPaintProperty("country-fills", "fill-opacity", fillOpacityExpr);
  }

  const outlineColorExpr: DataDrivenPropertyValueSpecification<string> =
    highlightedIso3s.length > 0
      ? [
          "case",
          ["in", EFFECTIVE_ISO3_EXPR, ["literal", highlightedIso3s]],
          "#34D399",
          "rgba(148, 163, 184, 0.16)",
        ]
      : "rgba(148, 163, 184, 0.24)";

  if (!map.getLayer("country-outlines")) {
    map.addLayer(
      {
        id: "country-outlines",
        type: "line",
        source: "countries",
        paint: {
          "line-color": outlineColorExpr,
          "line-width": highlightedIso3s.length > 0 ? 0.9 : 0.6,
        },
      },
      firstSymbolLayerId
    );
  } else {
    map.setPaintProperty("country-outlines", "line-color", outlineColorExpr);
  }

  const existingArcSource = map.getSource("powermap-arcs") as
    | { setData: (data: GeoJSON.FeatureCollection) => void }
    | undefined;
  if (existingArcSource) {
    existingArcSource.setData(arcsData);
  } else {
    map.addSource("powermap-arcs", { type: "geojson", data: arcsData });
  }

  const existingNodeSource = map.getSource("powermap-nodes") as
    | { setData: (data: GeoJSON.FeatureCollection) => void }
    | undefined;
  if (existingNodeSource) {
    existingNodeSource.setData(nodesData);
  } else {
    map.addSource("powermap-nodes", { type: "geojson", data: nodesData });
  }

  if (!map.getLayer("powermap-arcs-line")) {
    map.addLayer({
      id: "powermap-arcs-line",
      type: "line",
      source: "powermap-arcs",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": [
          "case",
          ["boolean", ["get", "selected"], false],
          "#F8FAFC",
          ["get", "color"],
        ],
        "line-opacity": [
          "case",
          ["boolean", ["get", "selected"], false],
          0.98,
          0.76,
        ],
        "line-width": [
          "case",
          ["boolean", ["get", "selected"], false],
          3.2,
          1.8,
        ],
      },
    });
  }

  if (!map.getLayer("powermap-nodes-circle")) {
    map.addLayer({
      id: "powermap-nodes-circle",
      type: "circle",
      source: "powermap-nodes",
      paint: {
        "circle-radius": [
          "case",
          ["==", ["get", "role"], "focus"],
          7.5,
          ["==", ["get", "role"], "selected"],
          6.5,
          4.5,
        ],
        "circle-color": ["get", "color"],
        "circle-stroke-color": "#070B14",
        "circle-stroke-width": 1.6,
      },
    });
  }
}

export function PowerMapCanvas({
  focusCountry,
  activeBloc,
  relations,
  selectedRelationId,
  onSelectRelation,
}: PowerMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  const [theme, setTheme] = useState<MapThemeId>("physical-terrain");
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [hoveredText, setHoveredText] = useState<string | null>(null);

  const arcsData = useMemo(
    () => buildRelationArcs(relations, selectedRelationId),
    [relations, selectedRelationId]
  );

  const nodesData = useMemo(
    () => buildRelationNodes(focusCountry, relations, activeBloc, selectedRelationId),
    [focusCountry, relations, activeBloc, selectedRelationId]
  );

  const highlightedIso3s = useMemo(
    () => activeBloc?.memberIso3s ?? [],
    [activeBloc]
  );

  const focusIso3 = activeBloc ? null : (focusCountry?.iso3 ?? null);

  const relationsRef = useRef(relations);
  const onSelectRef = useRef(onSelectRelation);
  const arcsRef = useRef(arcsData);
  const nodesRef = useRef(nodesData);
  const highlightedRef = useRef(highlightedIso3s);
  const focusIsoRef = useRef(focusIso3);

  useEffect(() => {
    relationsRef.current = relations;
    onSelectRef.current = onSelectRelation;
    arcsRef.current = arcsData;
    nodesRef.current = nodesData;
    highlightedRef.current = highlightedIso3s;
    focusIsoRef.current = focusIso3;
  }, [relations, onSelectRelation, arcsData, nodesData, highlightedIso3s, focusIso3]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let map: MapLibreMap;
    try {
      setWorkerUrl("/workers/maplibre-gl-worker.mjs");
      map = new MapLibreMap({
        container: containerRef.current,
        style: getStyleForTheme("physical-terrain"),
        center: [16, 22],
        zoom: 1.5,
        minZoom: 1.1,
        maxZoom: 7.5,
        attributionControl: false,
        renderWorldCopies: true,
      });
    } catch {
      requestAnimationFrame(() => {
        setMapError("Interactive WebGL alliance map could not initialize.");
      });
      return;
    }

    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution: MAP_THEME_OPTIONS[0].attribution,
      }),
      "bottom-right"
    );

    map.on("style.load", () => {
      ensurePowerMapLayers(
        map,
        arcsRef.current,
        nodesRef.current,
        highlightedRef.current,
        focusIsoRef.current
      );
    });

    map.on("load", () => {
      ensurePowerMapLayers(
        map,
        arcsRef.current,
        nodesRef.current,
        highlightedRef.current,
        focusIsoRef.current
      );
      setMapReady(true);
    });

    const handleArcHover = (e: MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const p = f.properties as Record<string, unknown> | undefined;
      if (p?.label) {
        setHoveredText(`${p.label} · ${p.relationshipType ?? ""}`);
      }
      map.getCanvas().style.cursor = "pointer";
    };

    const handleArcLeave = () => {
      setHoveredText(null);
      map.getCanvas().style.cursor = "";
    };

    const handleArcClick = (e: MapLayerMouseEvent) => {
      const relId = e.features?.[0]?.properties?.relationId as string | undefined;
      if (!relId) return;
      const match = relationsRef.current.find((r) => r.id === relId);
      if (match) onSelectRef.current(match);
    };

    map.on("mousemove", "powermap-arcs-line", handleArcHover);
    map.on("mouseleave", "powermap-arcs-line", handleArcLeave);
    map.on("click", "powermap-arcs-line", handleArcClick);

    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    ensurePowerMapLayers(map, arcsData, nodesData, highlightedIso3s, focusIso3);
  }, [mapReady, arcsData, nodesData, highlightedIso3s, focusIso3]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (activeBloc) {
      map.easeTo({ center: [16, 22], zoom: 1.4, duration: 700 });
      return;
    }
    if (focusCountry && focusCountry.lat !== null && focusCountry.lng !== null) {
      map.easeTo({
        center: [focusCountry.lng, focusCountry.lat],
        zoom: 1.6,
        duration: 700,
      });
    }
  }, [mapReady, activeBloc, focusCountry]);

  function handleThemeChange(nextTheme: MapThemeId) {
    setTheme(nextTheme);
    mapRef.current?.setStyle(getStyleForTheme(nextTheme));
  }

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-[#0A2342] shadow-md lg:h-[540px]">
      {mapError ? (
        <div className="flex h-full items-center justify-center p-6 text-xs text-slate-300">
          {mapError}
        </div>
      ) : (
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />
        </div>
      )}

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

        {hoveredText ? (
          <div className="kosmos-card-pop rounded-full border border-white/60 bg-white/92 px-3 py-1 text-[11px] font-medium text-slate-800 shadow-md backdrop-blur-xl">
            {hoveredText}
          </div>
        ) : null}
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-full border border-white/60 bg-white/90 px-3.5 py-1.5 text-[11px] text-slate-700 shadow-lg backdrop-blur-xl">
        <span className="inline-flex items-center gap-1.5">
          <Shield className="h-3 w-3 text-emerald-600" />
          <span>Alliance</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-sky-500" />
          <span>Treaty</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#D4A359]" />
          <span>Diplomatic</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-500" />
          <span>Sanctions</span>
        </span>
      </div>
    </div>
  );
}
