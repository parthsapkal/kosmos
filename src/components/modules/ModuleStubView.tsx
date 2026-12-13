import Link from "next/link";
import { ArrowLeft, Database, Layers } from "lucide-react";
import { SiteFooter } from "@/components/layout/SiteFooter";
import type { CoreModuleSpec } from "@/types/kosmos";

export function ModuleStubView({ module }: { module: CoreModuleSpec }) {
  return (
    <div className="flex flex-1 flex-col">
      <section className="mx-auto w-full max-w-5xl flex-1 px-4 py-16 sm:px-6 lg:px-8">
      <Link
        href="/"
        className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-400 hover:text-[#E5BD7E] transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to KOSMOS Overview
      </Link>

      <div className="mt-8 rounded-sm border border-slate-400/15 bg-[#0B1120] p-8 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-400/10 pb-6">
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-[#D4A359]">
              MODULE {module.index}
            </span>
            <span className="text-slate-600">/</span>
            <span className="rounded-sm border border-slate-400/20 bg-slate-800/60 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-slate-300">
              Scheduled: {module.phaseStatus}
            </span>
          </div>
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            Foundation Stub · Incremental Roadmap
          </span>
        </div>

        <h1 className="mt-6 font-serif text-3xl font-normal tracking-tight text-slate-100 sm:text-4xl">
          {module.name}
        </h1>
        <p className="mt-2 font-serif text-lg italic text-[#D4A359]">
          {module.tagline}
        </p>
        <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-300">
          {module.summary}
        </p>

        <div className="mt-8 grid gap-6 border-t border-slate-400/10 pt-8 sm:grid-cols-2">
          <div className="rounded-sm border border-slate-400/10 bg-[#070B14] p-5">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              <Layers className="h-3.5 w-3.5 text-[#D4A359]" />
              Core Analytical Question
            </div>
            <p className="mt-2 font-serif text-base text-slate-200">
              “{module.primaryQuestion}”
            </p>
          </div>

          <div className="rounded-sm border border-slate-400/10 bg-[#070B14] p-5">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              <Database className="h-3.5 w-3.5 text-sky-400" />
              Planned Public Data Inputs
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {module.dataSignals.map((signal) => (
                <span
                  key={signal}
                  className="rounded-sm border border-slate-400/15 bg-slate-900/70 px-2.5 py-1 font-mono text-[11px] text-slate-300"
                >
                  {signal}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
    <SiteFooter />
  </div>
  );
}
