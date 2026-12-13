import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { PowerMapClient } from "@/modules/powermap/PowerMapClient";

export const metadata: Metadata = {
  title: "PowerMap",
  description:
    "Explore international alliances, multilateral blocs, diplomatic treaties, and structural capacity grounded in official records.",
};

export default function PowerMapPage() {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 font-mono text-xs text-slate-400 sm:px-6 lg:px-8">
            Loading PowerMap...
          </div>
        }
      >
        <PowerMapClient />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
