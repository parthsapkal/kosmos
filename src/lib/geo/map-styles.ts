import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";

export const COUNTRY_FILL_COLOR_EXPRESSION: ExpressionSpecification = [
  "match",
  ["get", "MAPCOLOR7"],
  1,
  "#1E3F66",
  2,
  "#27544B",
  3,
  "#463B66",
  4,
  "#5C4630",
  5,
  "#345238",
  6,
  "#573848",
  7,
  "#334A5E",
  "#24354D",
];

export type MapThemeId = "dark-vector" | "tactical-charcoal" | "physical-terrain";

export interface MapThemeOption {
  id: MapThemeId;
  label: string;
  attribution: string;
}

export const MAP_THEME_OPTIONS: MapThemeOption[] = [
  {
    id: "physical-terrain",
    label: "Earth Satellite",
    attribution: "Esri World Imagery · Natural Earth",
  },
  {
    id: "dark-vector",
    label: "Night Vector",
    attribution: "OpenFreeMap · OpenStreetMap · Natural Earth",
  },
  {
    id: "tactical-charcoal",
    label: "Atlas Grid",
    attribution: "Natural Earth (Public Domain)",
  },
];

export const OPENFREEMAP_DARK_STYLE_URL =
  "https://tiles.openfreemap.org/styles/dark";

function buildGraticuleGeoJson(): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];

  for (let lng = -180; lng <= 180; lng += 20) {
    const coords: [number, number][] = [];
    for (let lat = -80; lat <= 80; lat += 5) {
      coords.push([lng, lat]);
    }
    features.push({
      type: "Feature",
      properties: { major: lng === 0 },
      geometry: { type: "LineString", coordinates: coords },
    });
  }

  for (let lat = -75; lat <= 75; lat += 15) {
    const coords: [number, number][] = [];
    for (let lng = -180; lng <= 180; lng += 10) {
      coords.push([lng, lat]);
    }
    features.push({
      type: "Feature",
      properties: { major: lat === 0 },
      geometry: { type: "LineString", coordinates: coords },
    });
  }

  return { type: "FeatureCollection", features };
}

export const TACTICAL_CHARCOAL_STYLE: StyleSpecification = {
  version: 8,
  name: "KOSMOS Tactical Grid",
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    graticule: {
      type: "geojson",
      data: buildGraticuleGeoJson(),
    },
    countries: {
      type: "geojson",
      data: "/geo/countries-110m.geojson",
      generateId: true,
    },
  },
  layers: [
    {
      id: "ocean-background",
      type: "background",
      paint: {
        "background-color": "#050912",
      },
    },
    {
      id: "graticule-lines",
      type: "line",
      source: "graticule",
      paint: {
        "line-color": [
          "case",
          ["boolean", ["get", "major"], false],
          "rgba(212, 163, 89, 0.22)",
          "rgba(125, 211, 252, 0.08)",
        ],
        "line-width": [
          "case",
          ["boolean", ["get", "major"], false],
          1.1,
          0.6,
        ],
      },
    },
    {
      id: "country-fills",
      type: "fill",
      source: "countries",
      paint: {
        "fill-color": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          "#735A36",
          COUNTRY_FILL_COLOR_EXPRESSION,
        ],
        "fill-opacity": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          0.95,
          0.88,
        ],
      },
    },
    {
      id: "country-borders",
      type: "line",
      source: "countries",
      paint: {
        "line-color": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          "#D4A359",
          "#3B547B",
        ],
        "line-width": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          1.4,
          0.85,
        ],
      },
    },
  ],
};

export const PHYSICAL_TERRAIN_STYLE: StyleSpecification = {
  version: 8,
  name: "KOSMOS Physical Terrain",
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    satellite: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 12,
    },
    labels: {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 12,
    },
    countries: {
      type: "geojson",
      data: "/geo/countries-110m.geojson",
      generateId: true,
    },
  },
  layers: [
    {
      id: "ocean-background",
      type: "background",
      paint: {
        "background-color": "#0A2342",
      },
    },
    {
      id: "satellite-imagery",
      type: "raster",
      source: "satellite",
      paint: {
        "raster-brightness-max": 0.98,
        "raster-brightness-min": 0.0,
        "raster-contrast": 0.06,
        "raster-saturation": 0.08,
      },
    },
    {
      id: "country-fills",
      type: "fill",
      source: "countries",
      paint: {
        "fill-color": COUNTRY_FILL_COLOR_EXPRESSION,
        "fill-opacity": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          0.36,
          0.14,
        ],
      },
    },
    {
      id: "country-borders",
      type: "line",
      source: "countries",
      paint: {
        "line-color": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          "#FDE68A",
          "rgba(226, 238, 250, 0.36)",
        ],
        "line-width": [
          "case",
          ["boolean", ["feature-state", "hover"], false],
          1.6,
          0.7,
        ],
      },
    },
    {
      id: "carto-dark-labels",
      type: "raster",
      source: "labels",
      paint: {
        "raster-opacity": 0.92,
      },
    },
  ],
};
