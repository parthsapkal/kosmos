import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { EventTrackerClient } from "@/modules/tracker/EventTrackerClient";

export const metadata: Metadata = {
  title: "Global Event Tracker",
  description:
    "Chronological geopolitical event feed with categories, involved countries, UTC timestamps, and original source links.",
};

export default function TrackerPage() {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 font-mono text-xs text-slate-400 sm:px-6 lg:px-8">
            Loading Global Event Tracker...
          </div>
        }
      >
        <EventTrackerClient />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
