import type { Metadata } from "next";
import { Suspense } from "react";
import { GeoPulseMap } from "@/modules/geopulse/GeoPulseMap";

export const metadata: Metadata = {
  title: "GeoPulse",
  description:
    "Interactive global geopolitical map connecting countries, events, and source attribution.",
};

export default function GeoPulsePage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center bg-[#050912] font-mono text-xs text-slate-400">
          Initializing GeoPulse map...
        </div>
      }
    >
      <GeoPulseMap />
    </Suspense>
  );
}
