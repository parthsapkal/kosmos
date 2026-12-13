import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ExplainedIndexClient } from "@/modules/explained/ExplainedIndexClient";

export const metadata: Metadata = {
  title: "World Explained",
  description:
    "Detailed geopolitical briefings separating verified facts and primary-source citations from historical context, actor motivations, and consequences.",
};

export default function ExplainedPage() {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 font-mono text-xs text-slate-400 sm:px-6 lg:px-8">
            Loading World Explained Briefings...
          </div>
        }
      >
        <ExplainedIndexClient />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
