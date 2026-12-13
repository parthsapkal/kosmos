import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { DependenciesExplorerClient } from "@/modules/dependencies/DependenciesExplorerClient";

export const metadata: Metadata = {
  title: "World Dependencies",
  description:
    "Explore international trade, energy, critical mineral supply chains, and macroeconomic dependencies from UN Comtrade, World Bank WDI, and Our World in Data.",
};

export default function DependenciesPage() {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 font-mono text-xs text-slate-400 sm:px-6 lg:px-8">
            Loading World Dependencies Explorer...
          </div>
        }
      >
        <DependenciesExplorerClient />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
