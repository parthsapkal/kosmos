"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Clock,
  Compass,
  Filter,
  Globe2,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { SourceAttribution } from "@/components/ui/SourceAttribution";
import { EVENT_CATEGORIES, getCategoryMeta } from "@/lib/data/event-categories";
import { getImportanceMeta } from "@/lib/data/event-importance";
import type {
  CountrySummaryDto,
  EventRecordDto,
  EventsQueryResult,
} from "@/lib/queries/events";
import type { EpistemicStatus, EventCategory } from "@/types/kosmos";

function formatUtcDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function cleanFeedSummary(summary: string, locationName: string | null): string {
  let cleaned = summary
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (locationName) {
    const escapedLoc = locationName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned.replace(new RegExp(`\\s*\\(${escapedLoc}\\)\\s*$`), "").trim();
  }
  return cleaned;
}

export function EventTrackerClient() {
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = useState(searchParams.get("q") ?? "");
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [category, setCategory] = useState<EventCategory | "">(
    (searchParams.get("category") as EventCategory) || ""
  );
  const [epistemicStatus, setEpistemicStatus] = useState<EpistemicStatus | "">(
    (searchParams.get("epistemicStatus") as EpistemicStatus) || ""
  );
  const [country, setCountry] = useState(
    (searchParams.get("country") ?? "").toUpperCase()
  );
  const [days, setDays] = useState(searchParams.get("days") ?? "");
  const [priority, setPriority] = useState<"" | "high" | "elevated">("");
  const [sort, setSort] = useState<"recent" | "importance">(
    searchParams.get("sort") === "importance" ? "importance" : "recent"
  );
  const [offset, setOffset] = useState(0);

  const [countries, setCountries] = useState<CountrySummaryDto[]>([]);
  const [eventsData, setEventsData] = useState<EventsQueryResult | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(searchInput.trim());
      setOffset(0);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const queryKey = `${q}:${category}:${epistemicStatus}:${country}:${days}:${priority}:${sort}:${offset}:${refreshTick}`;
  const loading = loadedKey !== queryKey;

  useEffect(() => {
    fetch("/api/countries")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.countries) {
          setCountries(json.countries);
        }
      })
      .catch(() => {
        // Non-fatal; country filter simply stays minimal if offline
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    params.set("limit", "25");
    params.set("offset", String(offset));
    if (q.trim()) params.set("q", q.trim());
    if (category) params.set("category", category);
    if (epistemicStatus) params.set("epistemicStatus", epistemicStatus);
    if (country) params.set("country", country);
    if (days) params.set("days", days);
    if (priority) params.set("priority", priority);
    if (sort !== "recent") params.set("sort", sort);

    fetch(`/api/events?${params.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        return json as EventsQueryResult;
      })
      .then((data) => {
        if (!cancelled) {
          setError(null);
          setEventsData(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load global events"
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedKey(queryKey);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [q, category, epistemicStatus, country, days, priority, sort, offset, queryKey]);

  const handleResetFilters = () => {
    setSearchInput("");
    setQ("");
    setCategory("");
    setEpistemicStatus("");
    setCountry("");
    setDays("");
    setPriority("");
    setSort("recent");
    setOffset(0);
  };

  const events: EventRecordDto[] = eventsData?.events ?? [];
  const total = eventsData?.total ?? 0;

  return (
    <div className="kosmos-fade-up mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="border-b border-slate-200/80 pb-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#1b5e9e]">
              News feed · Global Event Tracker
            </p>
            <h1 className="mt-1.5 font-serif text-3xl font-normal tracking-tight text-slate-900 sm:text-4xl">
              Live world event feed
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              Chronological stream of global geopolitical news with timestamps,
              original source links, and verification labels.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1b5e9e]/40 hover:text-[#1b5e9e]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Refresh
            </button>
            <Link
              href="/geopulse"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0C2136] px-4 py-2 text-xs font-medium text-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#133557]"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Open live map
            </Link>
          </div>
        </div>
      </header>

      {/* Filters */}
      <section
        aria-label="Event filters"
        className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <Filter className="h-3.5 w-3.5 text-[#1b5e9e]" aria-hidden="true" />
            <span>Filter events</span>
            {eventsData ? (
              <span className="font-normal text-slate-400">· {total} matching</span>
            ) : null}
          </div>
          {(searchInput || category || epistemicStatus || country || days || priority || sort !== "recent") ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-medium text-[#1b5e9e] hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {/* Keyword search */}
          <label className="relative block">
            <span className="sr-only">Search headlines</span>
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search headlines..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
            />
          </label>

          {/* Category */}
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as EventCategory | "");
              setOffset(0);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-800 focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
          >
            <option value="">All topics</option>
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>

          {/* Epistemic status */}
          <select
            aria-label="Filter by verification status"
            value={epistemicStatus}
            onChange={(e) => {
              setEpistemicStatus(e.target.value as EpistemicStatus | "");
              setOffset(0);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-800 focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
          >
            <option value="">All verification levels</option>
            <option value="verified_fact">Verified fact</option>
            <option value="corroborated_report">Corroborated report</option>
            <option value="unverified_report">Reported signal</option>
            <option value="analysis">Editorial analysis</option>
          </select>

          {/* Country */}
          <select
            aria-label="Filter by country"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setOffset(0);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-800 focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
          >
            <option value="">All countries ({countries.length})</option>
            {countries.map((c) => (
              <option key={c.iso3} value={c.iso3}>
                {c.name} [{c.iso3}]
                {c.eventCount > 0 ? ` (${c.eventCount})` : ""}
              </option>
            ))}
          </select>

          {/* Time window & priority */}
          <select
            aria-label="Filter by time window"
            value={days}
            onChange={(e) => {
              setDays(e.target.value);
              setOffset(0);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-800 focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
          >
            <option value="">All Time</option>
            <option value="1">Last 24 Hours</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
          </select>

          {/* Priority & ranking */}
          <div className="flex gap-2">
            <select
              aria-label="Filter by importance priority"
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value as "" | "high" | "elevated");
                setOffset(0);
              }}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-2 text-xs text-slate-800 focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
            >
              <option value="">All priority</option>
              <option value="high">High (70+)</option>
              <option value="elevated">Elevated (45+)</option>
            </select>
            <select
              aria-label="Sort news feed"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as "recent" | "importance");
                setOffset(0);
              }}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-2 text-xs text-slate-800 focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
            >
              <option value="recent">Latest</option>
              <option value="importance">Important</option>
            </select>
          </div>
        </div>
      </section>

      {/* Error State */}
      {error ? (
        <div className="mt-6 rounded-md border border-rose-300 bg-rose-50 p-4 text-xs text-rose-800">
          Failed to query events: {error}
        </div>
      ) : null}

      {/* Feed */}
      <section className="mt-6 space-y-3" aria-label="Event list">
        {loading && events.length === 0 ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading news feed">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="animate-pulse rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex gap-2">
                    <div className="h-5 w-20 rounded-full bg-slate-200/80" />
                    <div className="h-5 w-28 rounded-full bg-slate-100" />
                  </div>
                  <div className="h-4 w-28 rounded bg-slate-100" />
                </div>
                <div className="mt-3 h-6 w-3/4 rounded bg-slate-200/80" />
                <div className="mt-2 h-4 w-full rounded bg-slate-100" />
                <div className="mt-1.5 h-4 w-2/3 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs sm:p-10">
            <div className="flex items-center gap-2 text-xs font-medium text-[#1b5e9e]">
              <Globe2 className="h-4 w-4" aria-hidden="true" />
              <span>No matching events</span>
            </div>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
              {q || category || epistemicStatus || country || days
                ? "No records match the selected filters. Try broadening or clearing your filters."
                : "No live geopolitical events are currently indexed. Check back shortly as automated feeds sync every 2 hours."}
            </p>
            {(q || category || epistemicStatus || country || days) ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-4 rounded-full bg-[#0C2136] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#133557]"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        ) : (
          events.map((evt) => {
            const catMeta = getCategoryMeta(evt.category);
            const impMeta = getImportanceMeta(evt.importanceScore);
            const primarySource = evt.sources[0];

            return (
              <article
                key={evt.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1b5e9e]/40 hover:shadow-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-normal ${catMeta.badgeClass}`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: catMeta.colorHex }}
                      />
                      {catMeta.label}
                    </span>
                    <span
                      title={impMeta.summary}
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${impMeta.badgeClass}`}
                    >
                      {impMeta.label} · {evt.importanceScore}
                    </span>
                    <EpistemicBadge status={evt.epistemicStatus} />
                    {evt.countries.map((c) => (
                      <button
                        key={`${evt.id}-${c.iso3}-${c.role}`}
                        type="button"
                        onClick={() => {
                          setCountry(c.iso3);
                          setOffset(0);
                        }}
                        className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-700 transition-colors hover:bg-sky-50 hover:text-[#1b5e9e]"
                      >
                        {c.name} ({c.iso3})
                      </button>
                    ))}
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                    <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    {formatUtcDate(evt.occurredAt)}
                  </span>
                </div>

                <h2 className="mt-3 font-serif text-xl font-normal text-slate-900">
                  {primarySource?.originalUrl ? (
                    <a
                      href={primarySource.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="transition-colors hover:text-[#1b5e9e]"
                    >
                      {evt.title}
                    </a>
                  ) : (
                    evt.title
                  )}
                </h2>

                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {cleanFeedSummary(evt.summary, evt.locationName)}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-3">
                    {evt.locationName ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin className="h-3 w-3 text-[#1b5e9e]" aria-hidden="true" />
                        {evt.locationName}
                      </span>
                    ) : null}
                    {primarySource ? (
                      <SourceAttribution
                        sourceName={
                          primarySource.publisherDomain
                            ? `${primarySource.sourceName} · ${primarySource.publisherDomain}`
                            : primarySource.sourceName
                        }
                        license={primarySource.language ?? undefined}
                        url={primarySource.originalUrl}
                      />
                    ) : null}
                  </div>

                  <div className="flex items-center gap-3">
                    {evt.lat !== null && evt.lng !== null ? (
                      <Link
                        href={`/geopulse?event=${evt.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1b5e9e] hover:underline"
                      >
                        See on live map
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : evt.countries[0] ? (
                      <Link
                        href={`/geopulse?country=${evt.countries[0].iso3}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1b5e9e] hover:underline"
                      >
                        Inspect {evt.countries[0].iso3} on map
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Pagination */}
      {total > 25 ? (
        <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 font-mono text-xs text-slate-600">
          <span>
            Showing {offset + 1}–{Math.min(offset + events.length, total)} of{" "}
            {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((prev) => Math.max(0, prev - 25))}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40 hover:border-[#164E87]"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!eventsData?.hasMore}
              onClick={() => setOffset((prev) => prev + 25)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40 hover:border-[#164E87]"
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
