import type { Metadata } from "next";
import {
  ArrowLeft,
  ArrowUpRight,
  Clock,
  FileCheck2,
  Globe2,
  Radar,
  Shield,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { SourceAttribution } from "@/components/ui/SourceAttribution";
import { queryBriefingBySlug } from "@/lib/queries/briefings";

export const metadata: Metadata = {
  title: "Briefing | World Explained",
  description:
    "Epistemically structured geopolitical briefing separating verified factual records from historical context and strategic analysis.",
};

async function BriefingDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  const { slug } = await paramsPromise;
  const { briefing } = await queryBriefingBySlug(slug);

  if (!briefing) {
    notFound();
  }

  const primaryCountry = briefing.countries[0]?.iso3;

  return (
    <article className="kosmos-fade-up mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/explained"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1b5e9e] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to World Explained
        </Link>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Clock className="h-3.5 w-3.5" />
          <span>{briefing.readingTimeMinutes} min read</span>
          <span>·</span>
          <span>Updated {briefing.updatedAt.slice(0, 10)}</span>
        </div>
      </div>

      {/* Editorial Title Block */}
      <header className="mt-6 border-b border-slate-200/80 pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <EpistemicBadge status="verified_fact" />
          <EpistemicBadge status="analysis" />
        </div>

        <h1 className="mt-3 font-serif text-3xl font-normal leading-tight tracking-tight text-slate-900 sm:text-4xl">
          {briefing.title}
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-slate-600">
          {briefing.subtitle}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5">
            {briefing.countries.map((c) => (
              <Link
                key={c.iso3}
                href={`/dependencies?country=${c.iso3}`}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 shadow-xs transition-colors hover:border-[#1b5e9e]/50 hover:text-[#1b5e9e]"
              >
                {c.name} ({c.iso3})
              </Link>
            ))}
          </div>

          {primaryCountry ? (
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/dependencies?country=${primaryCountry}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-xs transition-transform hover:-translate-y-0.5 hover:border-[#1b5e9e]/40"
              >
                <Globe2 className="h-3.5 w-3.5 text-[#1b5e9e]" />
                Trade &amp; energy
              </Link>
              <Link
                href={`/powermap?country=${primaryCountry}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-xs transition-transform hover:-translate-y-0.5 hover:border-[#147463]/40"
              >
                <Shield className="h-3.5 w-3.5 text-[#147463]" />
                Alliances
              </Link>
              <Link
                href={`/geopulse?country=${primaryCountry}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-xs transition-transform hover:-translate-y-0.5 hover:border-[#b85c2d]/40"
              >
                <Radar className="h-3.5 w-3.5 text-[#b85c2d]" />
                Live map
              </Link>
            </div>
          ) : null}
        </div>
      </header>

      {/* Two-Column Epistemic Separation */}
      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Left: Verified Fact Ledger + Linked Reported Events */}
        <aside className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-emerald-600" />
                <h2 className="font-serif text-lg font-normal text-slate-900">
                  Verified fact ledger
                </h2>
              </div>
              <EpistemicBadge status="verified_fact" />
            </div>

            <ul className="mt-4 space-y-3">
              {briefing.verifiedFacts.map((fact, idx) => (
                <li
                  key={idx}
                  className="rounded-xl bg-slate-50/80 p-3.5"
                >
                  <p className="text-xs leading-relaxed text-slate-700">
                    {fact.statement}
                  </p>
                  <div className="mt-2.5 border-t border-slate-200/60 pt-2">
                    <SourceAttribution
                      sourceName={fact.sourceName}
                      url={fact.sourceUrl}
                      timestamp={fact.date}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {briefing.linkedEvents.length > 0 ? (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <h3 className="font-serif text-lg font-normal text-slate-900">
                Linked live event reports
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Recent reporting from Global Event Tracker
              </p>

              <div className="mt-4 space-y-3">
                {briefing.linkedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl bg-slate-50/80 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium capitalize text-[#1b5e9e]">
                        {ev.category.replace("_", " ")}
                      </span>
                      <EpistemicBadge status={ev.epistemicStatus} />
                    </div>
                    <p className="mt-1.5 text-xs font-medium leading-snug text-slate-900">
                      {ev.title}
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{ev.locationName}</span>
                      <Link
                        href={`/geopulse?event=${ev.id}`}
                        className="inline-flex items-center gap-1 font-medium text-[#1b5e9e] hover:underline"
                      >
                        See on map
                        <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </aside>

        {/* Right: Structured Editorial Analysis */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-amber-200/80 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-serif text-2xl font-normal text-slate-900">
                  Context, motivations &amp; consequences
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Analytical explanation — kept distinct from primary factual
                  records
                </p>
              </div>
              <EpistemicBadge status="analysis" />
            </div>

            <div className="mt-6 space-y-6">
              {briefing.analysisSections.map((sec, idx) => (
                <section
                  key={idx}
                  className="border-l-2 border-[#b85c2d]/50 pl-4"
                >
                  <span className="text-[11px] font-medium capitalize text-[#b85c2d]">
                    {sec.perspective.replace("_", " ")}
                  </span>
                  <h3 className="mt-1 font-serif text-xl font-normal text-slate-900">
                    {sec.heading}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {sec.body}
                  </p>
                </section>
              ))}
            </div>
          </section>

          {briefing.sources.length > 0 ? (
            <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <h3 className="text-xs font-medium text-slate-700">
                Primary &amp; multilateral sources cited
              </h3>
              <div className="mt-3 space-y-2.5">
                {briefing.sources.map((src, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-b-0 last:pb-0"
                  >
                    <div className="text-xs text-slate-600">
                      <span className="font-medium text-slate-900">
                        {src.sourceName}
                      </span>
                      {src.citationNote ? (
                        <span className="text-slate-500">
                          {" "}
                          — {src.citationNote}
                        </span>
                      ) : null}
                    </div>
                    <SourceAttribution
                      sourceName="Open source"
                      license={src.licenseType ?? undefined}
                      url={src.citationUrl}
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export default function BriefingDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 text-xs text-slate-500 sm:px-6 lg:px-8">
            Loading briefing...
          </div>
        }
      >
        <BriefingDetailContent paramsPromise={params} />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
