import { Suspense } from "react";
import { GeoPulseEntryExperience } from "@/modules/entry/GeoPulseEntryExperience";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center bg-[#030712] font-mono text-xs text-slate-400">
          Initializing KOSMOS...
        </div>
      }
    >
      <GeoPulseEntryExperience />
    </Suspense>
  );
}
