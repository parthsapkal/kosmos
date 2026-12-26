import type {
  ConnectDotsStep,
  CoreModuleSpec,
  PreviewSignalMarker,
  PublicDataSourceSpec,
} from "@/types/kosmos";

export const CORE_MODULES: CoreModuleSpec[] = [
  {
    id: "geopulse",
    index: "01",
    name: "GeoPulse",
    href: "/geopulse",
    tagline: "Spatial Geopolitical Monitor",
    summary:
      "Interactive global cartography plotting conflicts, elections, diplomatic summits, and maritime security developments with coordinate-level precision.",
    primaryQuestion: "Where are events unfolding right now?",
    phaseStatus: "Phase 2",
    dataSignals: ["GDELT v2", "ACLED", "UN ReliefWeb", "IFES Elections"],
  },
  {
    id: "dependencies",
    index: "02",
    name: "World Dependencies",
    href: "/dependencies",
    tagline: "Trade, Energy & Supply Chains",
    summary:
      "Trace bilateral commodity flows, energy import reliance, critical mineral chokepoints, and structural economic vulnerabilities across borders.",
    primaryQuestion: "What material dependencies bind nations together?",
    phaseStatus: "Phase 3",
    dataSignals: ["UN Comtrade", "World Bank WDI", "USGS Minerals", "OWID Energy"],
  },
  {
    id: "explained",
    index: "03",
    name: "World Explained",
    href: "/explained",
    tagline: "Long-Form Strategic Briefings",
    summary:
      "Editorial dispatches examining historical roots, state motivations, domestic constraints, and second-order geopolitical consequences.",
    primaryQuestion: "Why is this happening, and what follows?",
    phaseStatus: "Phase 4",
    dataSignals: ["Verified Fact Ledger", "Primary Treaties", "Archival Context"],
  },
  {
    id: "powermap",
    index: "04",
    name: "PowerMap",
    href: "/powermap",
    tagline: "Alliances, Blocs & Influence",
    summary:
      "Network and spatial views of formal defense pacts, multilateral institutions, diplomatic alignments, and strategic corridors.",
    primaryQuestion: "Who is aligned with whom, and under what obligations?",
    phaseStatus: "Phase 5",
    dataSignals: ["Correlates of War", "UN Treaty Series", "SIPRI Open Data"],
  },
  {
    id: "tracker",
    index: "05",
    name: "Global Event Tracker",
    href: "/tracker",
    tagline: "Chronological Source Ledger",
    summary:
      "Filterable, timestamped intelligence stream preserving original reporting links, country involvement tags, and fact-vs-analysis attribution.",
    primaryQuestion: "What is the verified chronological record?",
    phaseStatus: "Phase 2",
    dataSignals: ["UTC Timestamped", "Original Source URLs", "Country ISO3 Tags"],
  },
];

/**
 * Explicitly labeled simulated preview markers for the Phase 1 homepage map canvas.
 * Real live event feeds will replace these when Phase 2 ingestion pipelines are connected.
 */
export const PHASE1_PREVIEW_MARKERS: PreviewSignalMarker[] = [
  {
    id: "sim-suez-corridor",
    title: "Maritime Transit Chokepoint Monitor",
    region: "Red Sea & Suez Corridor",
    coordinates: [32.5498, 29.9668],
    category: "energy_resource",
    epistemicStatus: "analysis",
    isSimulated: true,
    note: "Simulated preview marker illustrating how GeoPulse connects maritime shipping corridors to World Dependencies.",
    linkedModule: "dependencies",
    sourceLabel: "Preview Placeholder · Phase 1",
  },
  {
    id: "sim-malacca-strait",
    title: "Indo-Pacific Energy Transit Node",
    region: "Strait of Malacca",
    coordinates: [101.2, 2.5],
    category: "economy_trade",
    epistemicStatus: "analysis",
    isSimulated: true,
    note: "Simulated preview marker demonstrating bilateral LNG and container throughput overlays planned for Phase 3.",
    linkedModule: "dependencies",
    sourceLabel: "Preview Placeholder · Phase 1",
  },
  {
    id: "sim-brussels-diplomacy",
    title: "Multilateral Security & Treaty Node",
    region: "Brussels, Belgium",
    coordinates: [4.3517, 50.8503],
    category: "diplomacy",
    epistemicStatus: "analysis",
    isSimulated: true,
    note: "Simulated preview marker illustrating alliance and treaty graph links planned for PowerMap.",
    linkedModule: "powermap",
    sourceLabel: "Preview Placeholder · Phase 1",
  },
  {
    id: "sim-hormuz-strait",
    title: "Hydrocarbon Export Corridor",
    region: "Strait of Hormuz",
    coordinates: [56.25, 26.56],
    category: "energy_resource",
    epistemicStatus: "analysis",
    isSimulated: true,
    note: "Simulated preview marker demonstrating energy supply sensitivity layers.",
    linkedModule: "explained",
    sourceLabel: "Preview Placeholder · Phase 1",
  },
  {
    id: "sim-panama-canal",
    title: "Interoceanic Trade Bottleneck",
    region: "Panama Canal",
    coordinates: [-79.918, 9.08],
    category: "economy_trade",
    epistemicStatus: "analysis",
    isSimulated: true,
    note: "Simulated preview marker illustrating climate-supply chain disruption modeling.",
    linkedModule: "tracker",
    sourceLabel: "Preview Placeholder · Phase 1",
  },
];

/**
 * Conceptual walkthrough demonstrating KOSMOS's cross-module architecture.
 * Uses structural geographic principles (not fabricated breaking news).
 */
export const CONNECT_DOTS_WALKTHROUGH: ConnectDotsStep[] = [
  {
    step: "01",
    moduleName: "GeoPulse",
    moduleHref: "/geopulse",
    epistemicStatus: "verified_fact",
    headline: "Event & Coordinate Anchor",
    detail:
      "Every geopolitical development is anchored to verified coordinates, a precise UTC timestamp, and involved ISO-3166 sovereign actors.",
    citationLabel: "Source-linked coordinates & UTC log",
  },
  {
    step: "02",
    moduleName: "World Dependencies",
    moduleHref: "/dependencies",
    epistemicStatus: "verified_fact",
    headline: "Material & Trade Exposure",
    detail:
      "Cross-reference the location against bilateral UN Comtrade flows, energy import ratios, and critical mineral supply bottlenecks.",
    citationLabel: "UN Comtrade / World Bank WDI",
  },
  {
    step: "03",
    moduleName: "PowerMap",
    moduleHref: "/powermap",
    epistemicStatus: "verified_fact",
    headline: "Treaty & Alliance Obligations",
    detail:
      "Inspect formal defense commitments, regional blocs, sanctions regimes, and diplomatic alignments governing how states respond.",
    citationLabel: "COW Alliances / Official Treaties",
  },
  {
    step: "04",
    moduleName: "World Explained",
    moduleHref: "/explained",
    epistemicStatus: "analysis",
    headline: "Structured Strategic Synthesis",
    detail:
      "Read long-form briefings where verified empirical facts are visually separated from historical interpretation and scenario analysis.",
    citationLabel: "Clearly labeled Analysis layer",
  },
];

export const PUBLIC_DATA_SOURCES: PublicDataSourceSpec[] = [
  {
    name: "Natural Earth Vector (110m / 50m)",
    organization: "Natural Earth",
    license: "Public Domain",
    domain: "Sovereign boundaries & cartography",
    url: "https://www.naturalearthdata.com/",
    modules: ["GeoPulse", "World Dependencies", "PowerMap"],
  },
  {
    name: "GDELT Project v2",
    organization: "The GDELT Project",
    license: "Open Data (Attribution)",
    domain: "Global news-derived event stream",
    url: "https://www.gdeltproject.org/",
    modules: ["GeoPulse", "Global Event Tracker"],
  },
  {
    name: "USGS Earthquake Hazards",
    organization: "U.S. Geological Survey",
    license: "Public Domain",
    domain: "Real-time global seismic events (M4.5+)",
    url: "https://earthquake.usgs.gov/earthquakes/feed/",
    modules: ["GeoPulse", "Global Event Tracker"],
  },
  {
    name: "NASA EONET",
    organization: "NASA Earth Observatory",
    license: "Public Domain / Open API",
    domain: "Active storms, wildfires & volcanic hazards",
    url: "https://eonet.gsfc.nasa.gov/docs/v3",
    modules: ["GeoPulse", "Global Event Tracker"],
  },
  {
    name: "GDACS Disaster & Humanitarian Alerts",
    organization: "United Nations & European Commission",
    license: "Public Domain",
    domain: "Global disaster & humanitarian impact alerts",
    url: "https://www.gdacs.org/",
    modules: ["GeoPulse", "Global Event Tracker"],
  },
  {
    name: "ACLED API",
    organization: "Armed Conflict Location & Event Data",
    license: "Non-Commercial Research / Attribution",
    domain: "Disaggregated conflict & protest events",
    url: "https://acleddata.com/",
    modules: ["GeoPulse", "Global Event Tracker"],
  },
  {
    name: "ReliefWeb API",
    organization: "UN OCHA",
    license: "CC BY 4.0",
    domain: "Humanitarian crises & situation reports",
    url: "https://reliefweb.int/",
    modules: ["GeoPulse", "Global Event Tracker", "World Explained"],
  },
  {
    name: "UN Comtrade & World Bank WDI",
    organization: "United Nations / World Bank",
    license: "Open Data / CC BY 4.0",
    domain: "Bilateral merchandise trade & macro indicators",
    url: "https://comtradeplus.un.org/",
    modules: ["World Dependencies"],
  },
  {
    name: "Correlates of War & SIPRI Open Data",
    organization: "COW Project / SIPRI",
    license: "Academic / Non-Commercial Attribution",
    domain: "Formal alliances, treaties & defense flows",
    url: "https://correlatesofwar.org/",
    modules: ["PowerMap", "World Explained"],
  },
];
