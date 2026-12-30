import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SourceAttribution } from "@/components/ui/SourceAttribution";
import { PUBLIC_DATA_SOURCES } from "@/lib/data/platform-data";

export const metadata: Metadata = {
  title: "Methodology & Data Standards",
  description:
    "KOSMOS epistemic standards, public data licensing registry, and attribution methodology.",
};

export default function MethodologyPage() {
  return (
    <div className="flex flex-1 flex-col">
      <section className="kosmos-fade-up mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-[#1b5e9e] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Kosmos map
        </Link>

        <header className="mt-6 border-b border-slate-200/80 pb-6">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1b5e9e]">
            <ShieldCheck className="h-4 w-4" />
            Data principles &amp; public registry
          </div>
          <h1 className="mt-2 font-serif text-3xl font-normal tracking-tight text-slate-900 sm:text-4xl">
            How Kosmos verifies and cites information
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Every record in Kosmos preserves its original publication date,
            source link, licensing terms, and verification label so readers can
            distinguish primary statistics from breaking news and commentary.
          </p>
        </header>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <EpistemicBadge status="verified_fact" />
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Empirical records from official registries, multilateral
              statistics (UN Comtrade, World Bank, OWID), or published treaties.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <EpistemicBadge status="corroborated_report" />
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Event reports cross-checked across multiple independent public
              monitoring feeds with preserved source URLs.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <EpistemicBadge status="analysis" />
            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              Historical context, actor motivations, and strategic briefings—never
              presented as raw empirical fact.
            </p>
          </div>
        </div>

        <div className="mt-10 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
          <h2 className="font-serif text-2xl font-normal text-slate-900">
            Publisher licensing &amp; metadata indexing policy
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            KOSMOS never downloads, stores, or republishes full copyrighted
            articles. Live geospatial monitoring combines open-licensed feeds
            (UN News, USGS Earthquake Hazards, NASA EONET, GDACS Alerts) with
            metadata indexed transparently by{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-800">
              KOSMOS-Metadata-Bot/1.0
            </code>
            .
          </p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-600">
            <li>
              <strong>Strict robots.txt &amp; nosnippet compliance:</strong>{" "}
              Every publisher domain&apos;s <code>/robots.txt</code> is checked
              before requesting link-preview metadata, and{" "}
              <code>X-Robots-Tag</code> / <code>&lt;meta name=&quot;robots&quot;&gt;</code>{" "}
              <code>nosnippet</code> directives are always honored.
            </li>
            <li>
              <strong>&lt;head&gt; link-preview tags only:</strong> Only
              publisher-provided OpenGraph / meta description preview tags inside{" "}
              <code>&lt;head&gt;</code> are read—article body paragraphs are
              never scraped.
            </li>
            <li>
              <strong>Direct source attribution:</strong> Every event node and
              feed card links directly to the original publisher URL so readers
              access full reporting at the source.
            </li>
          </ul>
        </div>

        <div className="mt-10">
          <h2 className="font-serif text-2xl font-normal text-slate-900">
            Approved public data sources
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Datasets evaluated for clear licensing, open access, and attribution.
          </p>

          <div className="mt-5 divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            {PUBLIC_DATA_SOURCES.map((src) => (
              <div
                key={src.name}
                className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <h3 className="text-sm font-medium text-slate-900">
                    {src.name}
                  </h3>
                  <p className="text-xs text-slate-500">{src.domain}</p>
                  <SourceAttribution
                    sourceName={src.organization}
                    license={src.license}
                    url={src.url}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {src.modules.map((mod) => (
                    <span
                      key={mod}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600"
                    >
                      {mod}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
