import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { getCategoryMeta } from "../../lib/data/event-categories.ts";
import { buildAntimeridianSafeArc } from "../../lib/geo/arcs.ts";
import type { CountrySummaryDto, EventRecordDto } from "../../lib/queries/events.ts";

export const CLUSTERED_EVENTS_SOURCE_ID = "live-events-clustered";
export const RAW_EVENTS_SOURCE_ID = "live-events-raw";
export const EVENT_ARCS_SOURCE_ID = "selected-event-arcs";

export const EVENT_INTERACTIVE_LAYERS = [
  "live-clusters",
  "live-unclustered-points",
  "live-events-raw-circles",
] as const;

export interface EventGeoJsonBundle {
  featureCollection: GeoJSON.FeatureCollection<GeoJSON.Point>;
  eventsById: Map<string, EventRecordDto>;
  coordById: Map<string, [number, number]>;
}

/**
 * Converts live events into a MapLibre-ready Point FeatureCollection with
 * deterministic spiral jitter only for exact-coincident coordinates.
 */
export function buildEventNodesGeoJson(
  events: EventRecordDto[],
  countryByIso3: Map<string, CountrySummaryDto>
): EventGeoJsonBundle {
  const seenCoords = new Map<string, number>();
  const eventsById = new Map<string, EventRecordDto>();
  const coordById = new Map<string, [number, number]>();
  const features: Array<GeoJSON.Feature<GeoJSON.Point>> = [];

  for (const evt of events) {
    let baseLng = evt.lng;
    let baseLat = evt.lat;

    if (baseLat === null || baseLng === null) {
      const linkedCountry = evt.countries
        .map((c) => countryByIso3.get(c.iso3))
        .find((c): c is CountrySummaryDto => Boolean(c));
      if (!linkedCountry) continue;
      baseLng = linkedCountry.centroidLng;
      baseLat = linkedCountry.centroidLat;
    }

    const coordKey = `${baseLng.toFixed(2)},${baseLat.toFixed(2)}`;
    const stackIdx = seenCoords.get(coordKey) ?? 0;
    seenCoords.set(coordKey, stackIdx + 1);

    const angle = stackIdx * 1.45;
    const offsetRadius = stackIdx === 0 ? 0 : 0.08 + Math.min(stackIdx, 10) * 0.045;
    const pinLng = baseLng + Math.cos(angle) * offsetRadius;
    const pinLat = Math.max(
      -82,
      Math.min(82, baseLat + Math.sin(angle) * offsetRadius * 0.7)
    );

    const catMeta = getCategoryMeta(evt.category);
    const prioritySortKey =
      evt.importanceTier === "high"
        ? 3
        : evt.importanceTier === "elevated"
          ? 2
          : 1;
    eventsById.set(evt.id, evt);
    coordById.set(evt.id, [pinLng, pinLat]);

    features.push({
      type: "Feature",
      id: evt.id,
      geometry: {
        type: "Point",
        coordinates: [pinLng, pinLat],
      },
      properties: {
        id: evt.id,
        title: evt.title,
        category: evt.category,
        colorHex: catMeta.colorHex,
        epistemicStatus: evt.epistemicStatus,
        locationPrecision: evt.locationPrecision ?? "country",
        importanceScore: evt.importanceScore,
        importanceTier: evt.importanceTier,
        prioritySortKey,
        occurredAt: evt.occurredAt,
      },
    });
  }

  return {
    featureCollection: {
      type: "FeatureCollection",
      features,
    },
    eventsById,
    coordById,
  };
}

/**
 * Builds antimeridian-safe arcs linking a selected event node to each involved
 * actor country centroid so cross-border connections render directly on GeoPulse.
 */
export function buildSelectedEventArcsGeoJson(
  selectedEvent: EventRecordDto | null,
  coordById: Map<string, [number, number]>,
  countryByIso3: Map<string, CountrySummaryDto>
): GeoJSON.FeatureCollection {
  if (!selectedEvent) {
    return { type: "FeatureCollection", features: [] };
  }

  const origin =
    coordById.get(selectedEvent.id) ??
    (selectedEvent.lng !== null && selectedEvent.lat !== null
      ? ([selectedEvent.lng, selectedEvent.lat] as [number, number])
      : null);

  const linkedCountries = selectedEvent.countries
    .map((c) => countryByIso3.get(c.iso3))
    .filter((c): c is CountrySummaryDto => Boolean(c));

  const features: GeoJSON.Feature[] = [];

  if (origin && linkedCountries.length > 0) {
    for (const country of linkedCountries) {
      const target: [number, number] = [country.centroidLng, country.centroidLat];
      const distSq =
        Math.pow(origin[0] - target[0], 2) + Math.pow(origin[1] - target[1], 2);

      if (distSq > 2.25) {
        features.push({
          type: "Feature",
          properties: { kind: "arc", iso3: country.iso3, name: country.name },
          geometry: buildAntimeridianSafeArc(origin, target, 28),
        });
      }

      features.push({
        type: "Feature",
        properties: { kind: "endpoint", iso3: country.iso3, name: country.name },
        geometry: {
          type: "Point",
          coordinates: target,
        },
      });
    }
  }

  // Also link co-actors directly when an event involves 2+ sovereign actors
  if (linkedCountries.length >= 2) {
    for (let i = 0; i < linkedCountries.length - 1; i++) {
      const a = linkedCountries[i];
      const b = linkedCountries[i + 1];
      const distSq =
        Math.pow(a.centroidLng - b.centroidLng, 2) +
        Math.pow(a.centroidLat - b.centroidLat, 2);
      if (distSq <= 2.25) continue;

      features.push({
        type: "Feature",
        properties: { kind: "arc", pair: `${a.iso3}-${b.iso3}` },
        geometry: buildAntimeridianSafeArc(
          [a.centroidLng, a.centroidLat],
          [b.centroidLng, b.centroidLat],
          28
        ),
      });
    }
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

export interface LiveEventLayerSyncOptions {
  nodesGeoJson: GeoJSON.FeatureCollection<GeoJSON.Point>;
  arcsGeoJson: GeoJSON.FeatureCollection;
  clusterEnabled: boolean;
  heatmapEnabled: boolean;
  selectedEventId: string | null;
}

/**
 * Idempotently attaches and updates WebGL cluster, raw node, heatmap, and
 * relationship arc layers on the active MapLibre style.
 */
export function syncLiveEventMapLayers(
  map: MapLibreMap,
  options: LiveEventLayerSyncOptions
) {
  if (!map.isStyleLoaded()) return;

  const {
    nodesGeoJson,
    arcsGeoJson,
    clusterEnabled,
    heatmapEnabled,
    selectedEventId,
  } = options;

  const clusteredSource = map.getSource(CLUSTERED_EVENTS_SOURCE_ID) as
    | GeoJSONSource
    | undefined;
  if (clusteredSource) {
    clusteredSource.setData(nodesGeoJson);
  } else {
    map.addSource(CLUSTERED_EVENTS_SOURCE_ID, {
      type: "geojson",
      data: nodesGeoJson,
      cluster: true,
      clusterMaxZoom: 6,
      clusterRadius: 42,
    });
  }

  const rawSource = map.getSource(RAW_EVENTS_SOURCE_ID) as
    | GeoJSONSource
    | undefined;
  if (rawSource) {
    rawSource.setData(nodesGeoJson);
  } else {
    map.addSource(RAW_EVENTS_SOURCE_ID, {
      type: "geojson",
      data: nodesGeoJson,
    });
  }

  const arcsSource = map.getSource(EVENT_ARCS_SOURCE_ID) as
    | GeoJSONSource
    | undefined;
  if (arcsSource) {
    arcsSource.setData(arcsGeoJson);
  } else {
    map.addSource(EVENT_ARCS_SOURCE_ID, {
      type: "geojson",
      data: arcsGeoJson,
    });
  }

  // 1. Signal density heatmap layer
  if (!map.getLayer("live-events-heatmap")) {
    map.addLayer({
      id: "live-events-heatmap",
      type: "heatmap",
      source: RAW_EVENTS_SOURCE_ID,
      layout: {
        visibility: heatmapEnabled ? "visible" : "none",
      },
      paint: {
        "heatmap-weight": [
          "match",
          ["get", "importanceTier"],
          "high",
          1.5,
          "elevated",
          1.1,
          0.7,
        ],
        "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 1, 0.7, 6, 1.6],
        "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 1, 18, 6, 32],
        "heatmap-opacity": 0.72,
        "heatmap-color": [
          "interpolate",
          ["linear"],
          ["heatmap-density"],
          0,
          "rgba(15, 23, 42, 0)",
          0.2,
          "rgba(56, 189, 248, 0.45)",
          0.45,
          "rgba(250, 204, 21, 0.68)",
          0.7,
          "rgba(249, 115, 22, 0.82)",
          1,
          "rgba(239, 68, 68, 0.92)",
        ],
      },
    });
  } else {
    map.setLayoutProperty(
      "live-events-heatmap",
      "visibility",
      heatmapEnabled ? "visible" : "none"
    );
  }

  // 2. Selected node connected-country arcs
  if (!map.getLayer("selected-event-arcs-line")) {
    map.addLayer({
      id: "selected-event-arcs-line",
      type: "line",
      source: EVENT_ARCS_SOURCE_ID,
      filter: ["==", ["get", "kind"], "arc"],
      paint: {
        "line-color": "#38bdf8",
        "line-width": 2.1,
        "line-dasharray": [2.2, 1.4],
        "line-opacity": 0.9,
      },
    });
  }

  if (!map.getLayer("selected-event-arcs-nodes")) {
    map.addLayer({
      id: "selected-event-arcs-nodes",
      type: "circle",
      source: EVENT_ARCS_SOURCE_ID,
      filter: ["==", ["get", "kind"], "endpoint"],
      paint: {
        "circle-radius": 4.5,
        "circle-color": "#0284c7",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 1.5,
      },
    });
  }

  // 3. Clustered nodes & raw node layers
  const clusterVisibility = clusterEnabled ? "visible" : "none";
  const rawVisibility = clusterEnabled ? "none" : "visible";

  if (!map.getLayer("live-events-raw-circles")) {
    map.addLayer({
      id: "live-events-raw-circles",
      type: "circle",
      source: RAW_EVENTS_SOURCE_ID,
      layout: {
        visibility: rawVisibility,
        "circle-sort-key": ["get", "prioritySortKey"],
      },
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          1.2,
          [
            "match",
            ["get", "importanceTier"],
            "high",
            6.2,
            "elevated",
            4.8,
            3.6,
          ],
          6,
          [
            "match",
            ["get", "importanceTier"],
            "high",
            9.2,
            "elevated",
            7.2,
            5.6,
          ],
        ],
        "circle-color": ["get", "colorHex"],
        "circle-stroke-color": [
          "case",
          ["==", ["get", "importanceTier"], "high"],
          "#FEF08A",
          ["==", ["get", "locationPrecision"], "country"],
          "#cbd5e1",
          "#ffffff",
        ],
        "circle-stroke-width": [
          "case",
          ["==", ["get", "importanceTier"], "high"],
          1.8,
          1.2,
        ],
        "circle-opacity": [
          "case",
          ["==", ["get", "importanceTier"], "high"],
          0.98,
          ["==", ["get", "locationPrecision"], "country"],
          0.72,
          0.88,
        ],
      },
    });
  } else {
    map.setLayoutProperty("live-events-raw-circles", "visibility", rawVisibility);
  }

  if (!map.getLayer("live-unclustered-halo")) {
    map.addLayer({
      id: "live-unclustered-halo",
      type: "circle",
      source: CLUSTERED_EVENTS_SOURCE_ID,
      filter: ["!", ["has", "point_count"]],
      layout: {
        visibility: clusterVisibility,
        "circle-sort-key": ["get", "prioritySortKey"],
      },
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          1.2,
          ["match", ["get", "importanceTier"], "high", 11.5, 7.5],
          6,
          ["match", ["get", "importanceTier"], "high", 16.5, 10.5],
        ],
        "circle-color": ["get", "colorHex"],
        "circle-opacity": [
          "case",
          ["==", ["get", "importanceTier"], "high"],
          0.34,
          0.18,
        ],
      },
    });
  } else {
    map.setLayoutProperty("live-unclustered-halo", "visibility", clusterVisibility);
  }

  if (!map.getLayer("live-unclustered-points")) {
    map.addLayer({
      id: "live-unclustered-points",
      type: "circle",
      source: CLUSTERED_EVENTS_SOURCE_ID,
      filter: ["!", ["has", "point_count"]],
      layout: {
        visibility: clusterVisibility,
        "circle-sort-key": ["get", "prioritySortKey"],
      },
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["zoom"],
          1.2,
          [
            "match",
            ["get", "importanceTier"],
            "high",
            6.5,
            "elevated",
            5.0,
            3.8,
          ],
          6,
          [
            "match",
            ["get", "importanceTier"],
            "high",
            9.6,
            "elevated",
            7.4,
            5.8,
          ],
        ],
        "circle-color": ["get", "colorHex"],
        "circle-stroke-color": [
          "case",
          ["==", ["get", "importanceTier"], "high"],
          "#FEF08A",
          ["==", ["get", "locationPrecision"], "country"],
          "#cbd5e1",
          "#ffffff",
        ],
        "circle-stroke-width": [
          "case",
          ["==", ["get", "importanceTier"], "high"],
          2.0,
          1.35,
        ],
        "circle-opacity": [
          "case",
          ["==", ["get", "importanceTier"], "high"],
          0.98,
          ["==", ["get", "locationPrecision"], "country"],
          0.74,
          0.9,
        ],
      },
    });
  } else {
    map.setLayoutProperty("live-unclustered-points", "visibility", clusterVisibility);
  }

  if (!map.getLayer("live-clusters")) {
    map.addLayer({
      id: "live-clusters",
      type: "circle",
      source: CLUSTERED_EVENTS_SOURCE_ID,
      filter: ["has", "point_count"],
      layout: { visibility: clusterVisibility },
      paint: {
        "circle-color": [
          "step",
          ["get", "point_count"],
          "#0C2136",
          12,
          "#1b5e9e",
          35,
          "#0f766e",
        ],
        "circle-radius": ["step", ["get", "point_count"], 13, 12, 17, 35, 22],
        "circle-stroke-color": "rgba(186, 230, 253, 0.85)",
        "circle-stroke-width": 1.75,
        "circle-opacity": 0.92,
      },
    });
  } else {
    map.setLayoutProperty("live-clusters", "visibility", clusterVisibility);
  }

  if (!map.getLayer("live-cluster-count")) {
    map.addLayer({
      id: "live-cluster-count",
      type: "symbol",
      source: CLUSTERED_EVENTS_SOURCE_ID,
      filter: ["has", "point_count"],
      layout: {
        visibility: clusterVisibility,
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
      },
      paint: {
        "text-color": "#ffffff",
      },
    });
  } else {
    map.setLayoutProperty("live-cluster-count", "visibility", clusterVisibility);
  }

  // 4. Outer focus ring on active selected event
  const activeFilter: FilterSpecification = [
    "==",
    ["get", "id"],
    selectedEventId ?? "",
  ];
  if (!map.getLayer("selected-event-highlight")) {
    map.addLayer({
      id: "selected-event-highlight",
      type: "circle",
      source: RAW_EVENTS_SOURCE_ID,
      filter: activeFilter,
      paint: {
        "circle-radius": 12,
        "circle-color": "rgba(250, 204, 21, 0.16)",
        "circle-stroke-color": "#fde047",
        "circle-stroke-width": 2.2,
      },
    });
  } else {
    map.setFilter("selected-event-highlight", activeFilter);
  }
}
