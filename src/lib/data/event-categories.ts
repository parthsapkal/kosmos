import type { EventCategory } from "../../types/kosmos.ts";

export interface EventCategoryMeta {
  id: EventCategory;
  label: string;
  roleSummary: string;
  colorHex: string;
  badgeClass: string;
}

export const EVENT_CATEGORIES: EventCategoryMeta[] = [
  {
    id: "conflict",
    label: "Conflict",
    roleSummary: "Armed clashes, airstrikes, shelling, bombardments",
    colorHex: "#F87171",
    badgeClass: "border-rose-300 bg-rose-50 text-rose-900",
  },
  {
    id: "security",
    label: "Security",
    roleSummary: "Defense posture, border & maritime security alerts",
    colorHex: "#2DD4BF",
    badgeClass: "border-teal-300 bg-teal-50 text-teal-900",
  },
  {
    id: "diplomacy",
    label: "Diplomacy",
    roleSummary: "Summits, treaties, state visits, bilateral talks",
    colorHex: "#60A5FA",
    badgeClass: "border-sky-300 bg-sky-50 text-sky-900",
  },
  {
    id: "economy_trade",
    label: "Economy & Trade",
    roleSummary: "Tariffs, sanctions, central banks, supply chains",
    colorHex: "#D4A359",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900",
  },
  {
    id: "energy_resource",
    label: "Energy & Resource",
    roleSummary: "Oil, LNG, pipelines, nuclear & critical minerals",
    colorHex: "#FB923C",
    badgeClass: "border-orange-300 bg-orange-50 text-orange-900",
  },
  {
    id: "disaster",
    label: "Disaster & Seismic",
    roleSummary: "USGS earthquakes & NASA natural hazard telemetry",
    colorHex: "#F59E0B",
    badgeClass: "border-amber-300 bg-amber-50 text-amber-900",
  },
  {
    id: "humanitarian",
    label: "Humanitarian",
    roleSummary: "Displacement, relief operations & GDACS emergencies",
    colorHex: "#F472B6",
    badgeClass: "border-pink-300 bg-pink-50 text-pink-900",
  },
  {
    id: "election",
    label: "Election",
    roleSummary: "National ballots, referendums & leadership votes",
    colorHex: "#C084FC",
    badgeClass: "border-purple-300 bg-purple-50 text-purple-900",
  },
  {
    id: "governance",
    label: "Governance",
    roleSummary: "Domestic policy, parliaments & public institutions",
    colorHex: "#94A3B8",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
  },
];

export function getCategoryMeta(category: EventCategory): EventCategoryMeta {
  return (
    EVENT_CATEGORIES.find((c) => c.id === category) ??
    EVENT_CATEGORIES.find((c) => c.id === "governance") ??
    EVENT_CATEGORIES[0]
  );
}
