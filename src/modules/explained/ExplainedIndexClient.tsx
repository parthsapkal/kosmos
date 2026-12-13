"use client";

import { ArrowRight, BookOpen, Clock, FileCheck2, Layers } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import type {
  BriefingCountryDto,
  BriefingRecordDto,
  BriefingsQueryResult,
} from "@/lib/queries/briefings-dto";

export function ExplainedIndexClient() {
  const searchParams = useSearchParams();
  const initialCountry = (searchParams.get("country") ?? "").toUpperCase();

  const [countryFilter, setCountryFilter] = useState(
    /^[A-Z]{3}$/.test(initialCountry) ? initialCountry : ""
  );
  const [briefings, setBriefings] = useState<BriefingRecordDto[]>([]);
  const [availableCountries, setAvailableCountries] = useState<
    BriefingCountryDto[]
  >([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const queryKey = countryFilter || "ALL";
  const isLoading = loadedKey !== queryKey;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (countryFilter) params.set("country", countryFilter);

    fetch(`/api/briefings?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errJson?.error ?? `Briefings request failed (${res.status})`
          );
        }
        return (await res.json()) as BriefingsQueryResult;
      })
      .then((payload) => {
        if (cancelled) return;
        setBriefings(payload.briefings);
        setAvailableCountries(payload.availableCountries);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to load briefings."
        );
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(queryKey);
      });

    return () => {
      cancelled = true;
    };
  }, [countryFilter, queryKey]);

  return (
    <div className="kosmos-fade-up mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#b85c2d]">
              Explainers · World Explained
            </span>
            <EpistemicBadge status="verified_fact" />
            <EpistemicBadge status="analysis" />
          </div>
          <h1 className="mt-1.5 font-serif text-3xl font-normal tracking-tight text-slate-900 sm:text-4xl">
            Why global events happen
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Plain-language geopolitical guides separating proven primary data
            from historical background, actors&apos; goals, and real-world
            consequences.
          </p>
        </div>

        <div className="min-w-[230px]">
          <label
            htmlFor="explained-country-filter"
            className="block text-xs font-medium text-slate-500"
          >
            Filter by country
          </label>
          <select
            id="explained-country-filter"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs transition-colors focus:border-[#1b5e9e] focus:outline-none"
          >
            <option value="">All countries ({availableCountries.length})</option>
            {availableCountries.map((c) => (
              <option key={c.iso3} value={c.iso3}>
                {c.name} ({c.iso3})
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMsg ? (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      ) : null}

      {/* Briefing Grid */}
      <section className="mt-8 grid gap-6 md:grid-cols-2">
        {briefings.length > 0 ? (
          briefings.map((briefing) => (
            <article
              key={briefing.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-[#1b5e9e]/40 hover:shadow-lg"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#1b5e9e]">
                    <BookOpen className="h-3.5 w-3.5" />
                    Briefing
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {briefing.readingTimeMinutes} min read
                  </span>
                </div>

                <Link href={`/explained/${briefing.slug}`} className="group block">
                  <h2 className="mt-3 font-serif text-2xl font-normal leading-snug text-slate-900 transition-colors group-hover:text-[#1b5e9e]">
                    {briefing.title}
                  </h2>
                </Link>

                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {briefing.subtitle}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {briefing.countries.map((c) => (
                    <span
                      key={c.iso3}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600"
                    >
                      {c.iso3}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <FileCheck2 className="h-3.5 w-3.5" />
                    {briefing.verifiedFacts.length} verified facts
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <Layers className="h-3.5 w-3.5" />
                    {briefing.analysisSections.length} analysis sections
                  </span>
                </div>

                <Link
                  href={`/explained/${briefing.slug}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1b5e9e] hover:underline"
                >
                  Read briefing
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </article>
          ))
        ) : (
          <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
            {isLoading
              ? "Loading editorial briefings..."
              : "No published briefings match the selected country filter."}
          </div>
        )}
      </section>
    </div>
  );
}
