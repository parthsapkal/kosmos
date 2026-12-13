"use client";

import {
  Anchor,
  ArrowLeftRight,
  ArrowUpRight,
  Globe2,
  Radar,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { SourceAttribution } from "@/components/ui/SourceAttribution";
import {
  STRATEGIC_COMMODITIES,
  type MaritimeChokepointRef,
} from "@/lib/data/dependency-commodities";
import type {
  CountryIndicatorDto,
  DependenciesQueryResult,
  DependencyFlowDto,
} from "@/lib/queries/dependencies-dto";
import { DependenciesMap } from "./DependenciesMap";

function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0";
  if (amount >= 1e12) return `$${(amount / 1e12).toFixed(2)}T`;
  if (amount >= 1e9) return `$${(amount / 1e9).toFixed(2)}B`;
  if (amount >= 1e6) return `$${(amount / 1e6).toFixed(1)}M`;
  if (amount >= 1e3) return `$${(amount / 1e3).toFixed(1)}K`;
  return `$${amount.toFixed(0)}`;
}

function formatIndicatorValue(ind: CountryIndicatorDto): string {
  if (ind.indicatorCode === "NY.GDP.MKTP.CD") {
    return formatCompactUsd(ind.metricValue);
  }
  if (ind.indicatorCode === "OWID.PRIMARY_ENERGY_TWH") {
    return `${ind.metricValue.toLocaleString("en-US", { maximumFractionDigits: 1 })} TWh`;
  }
  if (
    ind.indicatorCode === "NE.TRD.GNFS.ZS" ||
    ind.indicatorCode === "EG.IMP.CONS.ZS"
  ) {
    return `${ind.metricValue.toFixed(1)}%`;
  }
  return `${ind.metricValue.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${ind.metricUnit}`;
}

export function DependenciesExplorerClient() {
  const searchParams = useSearchParams();
  const initialCountry = (searchParams.get("country") ?? "USA").toUpperCase();
  const initialHs = searchParams.get("hs") ?? "2709";
  const initialDir =
    searchParams.get("dir") === "exports" ? "exports" : "imports";

  const [country, setCountry] = useState(
    /^[A-Z]{3}$/.test(initialCountry) ? initialCountry : "USA"
  );
  const [hsCode, setHsCode] = useState(initialHs);
  const [direction, setDirection] = useState<"imports" | "exports">(initialDir);
  const [showChokepoints, setShowChokepoints] = useState(true);

  const [data, setData] = useState<DependenciesQueryResult | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedFlow, setSelectedFlow] = useState<DependencyFlowDto | null>(
    null
  );
  const [selectedChokepoint, setSelectedChokepoint] =
    useState<MaritimeChokepointRef | null>(null);

  const queryKey = `${country}:${hsCode}:${direction}`;
  const isLoading = loadedKey !== queryKey;

  useEffect(() => {
    let cancelled = false;

    const params = new URLSearchParams({
      country,
      hsCode,
      direction,
      limit: "12",
    });

    fetch(`/api/dependencies?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errJson?.error ?? `Dependencies request failed (${res.status})`
          );
        }
        return (await res.json()) as DependenciesQueryResult;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setSelectedFlow(payload.flows[0] ?? null);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Unable to load trade flows."
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedKey(queryKey);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [country, hsCode, direction, queryKey]);

  const focusName = data?.focusCountry?.name ?? country;
  const countriesList =
    data?.availableCountries && data.availableCountries.length > 0
      ? data.availableCountries
      : [{ iso3: country, name: focusName }];

  const indicatorOrder = [
    "NY.GDP.MKTP.CD",
    "NE.TRD.GNFS.ZS",
    "EG.IMP.CONS.ZS",
    "OWID.PRIMARY_ENERGY_TWH",
  ];
  const orderedIndicators = [...(data?.indicators ?? [])].sort((a, b) => {
    const ai = indicatorOrder.indexOf(a.indicatorCode);
    const bi = indicatorOrder.indexOf(b.indicatorCode);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  return (
    <div className="kosmos-fade-up mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-[#1b5e9e]">
              Trade &amp; energy atlas
            </span>
            <EpistemicBadge status="verified_fact" />
          </div>
          <h1 className="mt-1.5 font-serif text-3xl font-normal tracking-tight text-slate-900 sm:text-4xl">
            Where countries get vital resources
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Trace who supplies crude oil, natural gas, semiconductors, wheat,
            and copper to major economies, alongside global maritime
            chokepoints.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/geopulse?country=${country}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1b5e9e]/40 hover:text-[#1b5e9e]"
          >
            <Radar className="h-3.5 w-3.5 text-[#b85c2d]" />
            Events in {country}
          </Link>
          <Link
            href={`/powermap?country=${country}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#147463]/40 hover:text-[#147463]"
          >
            <Globe2 className="h-3.5 w-3.5 text-[#147463]" />
            {country} alliances
          </Link>
        </div>
      </div>

      {/* Control Strip */}
      <section className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="grid gap-4 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-3">
            <label
              htmlFor="dependency-country-select"
              className="block text-xs font-medium text-slate-500"
            >
              Country
            </label>
            <select
              id="dependency-country-select"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm text-slate-900 transition-colors focus:border-[#1b5e9e] focus:bg-white focus:outline-none"
            >
              {countriesList.map((c) => (
                <option key={c.iso3} value={c.iso3}>
                  {c.name} ({c.iso3})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-6">
            <span className="block text-xs font-medium text-slate-500">
              Resource or product
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {STRATEGIC_COMMODITIES.map((comm) => {
                const active = hsCode === comm.hsCode;
                return (
                  <button
                    key={comm.hsCode}
                    type="button"
                    onClick={() => setHsCode(comm.hsCode)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                      active
                        ? "bg-[#0C2136] text-white shadow-xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                    }`}
                  >
                    {comm.shortLabel}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setHsCode("all")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                  hsCode === "all"
                    ? "bg-[#0C2136] text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                }`}
              >
                All resources
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-2 lg:col-span-3 lg:justify-end">
            <div>
              <span className="block text-xs font-medium text-slate-500">
                Direction
              </span>
              <div className="mt-1.5 inline-flex rounded-full bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setDirection("imports")}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-200 ${
                    direction === "imports"
                      ? "bg-white text-[#0C2136] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Imports
                </button>
                <button
                  type="button"
                  onClick={() => setDirection("exports")}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-200 ${
                    direction === "exports"
                      ? "bg-white text-[#0C2136] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Exports
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowChokepoints((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                showChokepoints
                  ? "bg-amber-100 text-amber-900"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Anchor className="h-3.5 w-3.5" />
              Chokepoints
            </button>
          </div>
        </div>
      </section>

      {errorMsg ? (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      ) : null}

      {/* Macroeconomic & Energy Profile Strip */}
      <section className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {orderedIndicators.length > 0 ? (
          orderedIndicators.map((ind) => (
            <div
              key={ind.indicatorCode}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">
                    {ind.indicatorName}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">
                    {ind.periodYear}
                  </span>
                </div>
                <div className="mt-2 font-serif text-2xl font-normal text-slate-900">
                  {formatIndicatorValue(ind)}
                </div>
                {ind.indicatorCode === "EG.IMP.CONS.ZS" ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {ind.metricValue < 0
                      ? "Net energy exporter"
                      : "Net energy importer (% of use)"}
                  </p>
                ) : null}
              </div>
              <div className="mt-3 border-t border-slate-100 pt-2">
                <SourceAttribution
                  sourceName={ind.sourceName}
                  license={ind.sourceLicense ?? undefined}
                  url={ind.originalUrl ?? undefined}
                />
              </div>
            </div>
          ))
        ) : (
          <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
            {isLoading
              ? `Loading macroeconomic and energy profile for ${country}...`
              : `No World Bank or OWID energy indicators cached for ${country}.`}
          </div>
        )}
      </section>

      {/* Main Split Workspace */}
      <section className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Map + Selected Flow Card */}
        <div className="flex flex-col gap-3.5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-normal text-slate-900">
                {focusName} · {data?.commodity.label ?? "Trade corridors"}
              </h2>
              <p className="text-xs text-slate-500">
                {direction === "imports"
                  ? `Primary suppliers into ${focusName} (2023)`
                  : `Top export destinations from ${focusName} (2023)`}
              </p>
            </div>
            {isLoading ? (
              <span className="text-xs text-[#1b5e9e]">Updating map...</span>
            ) : null}
          </div>

          <DependenciesMap
            focusCountry={data?.focusCountry ?? null}
            flows={data?.flows ?? []}
            direction={direction}
            showChokepoints={showChokepoints}
            selectedFlowId={selectedFlow?.id ?? null}
            selectedChokepoint={selectedChokepoint}
            onSelectFlow={setSelectedFlow}
            onSelectChokepoint={setSelectedChokepoint}
          />

          {selectedFlow ? (
            <div className="kosmos-card-pop rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-700">
                  <ArrowLeftRight className="h-3.5 w-3.5 text-[#1b5e9e]" />
                  <span>
                    {selectedFlow.sourceIso3} → {selectedFlow.targetIso3}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-[#b85c2d]">
                    {selectedFlow.relationshipType}
                  </span>
                </div>
                <EpistemicBadge status={selectedFlow.epistemicStatus} />
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <div className="text-[11px] text-slate-500">
                    {direction === "imports" ? "Supplier" : "Destination"}
                  </div>
                  <div className="text-sm font-medium text-slate-900">
                    {selectedFlow.partnerName} ({selectedFlow.partnerIso3})
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">
                    Trade value ({selectedFlow.periodYear ?? 2023})
                  </div>
                  <div className="text-sm font-medium text-slate-900">
                    {formatCompactUsd(selectedFlow.metricValue)} USD
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">
                    Share of top partners
                  </div>
                  <div className="text-sm font-medium text-[#1b5e9e]">
                    {selectedFlow.sharePct.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <SourceAttribution
                  sourceName={selectedFlow.sourceName}
                  license={selectedFlow.sourceLicense ?? undefined}
                  url={selectedFlow.originalUrl ?? undefined}
                  timestamp={
                    selectedFlow.periodYear
                      ? `Period ${selectedFlow.periodYear}`
                      : undefined
                  }
                />
                <Link
                  href={`/tracker?country=${selectedFlow.partnerIso3}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1b5e9e] hover:underline"
                >
                  Recent news involving {selectedFlow.partnerIso3}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        {/* Right: Concentration Metrics & Partner Ledger */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-serif text-lg font-normal text-slate-900">
                  {direction === "imports" ? "Top suppliers" : "Top buyers"}
                </h3>
                <p className="text-xs text-slate-500">
                  Share among top tracked UN Comtrade partners
                </p>
              </div>
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">Tracked total</div>
                <div className="mt-1 text-sm font-medium text-slate-900">
                  {formatCompactUsd(data?.concentration.trackedTotalValue ?? 0)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">Top 1 share</div>
                <div className="mt-1 text-sm font-medium text-[#b85c2d]">
                  {(data?.concentration.top1SharePct ?? 0).toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] text-slate-500">Top 3 share</div>
                <div className="mt-1 text-sm font-medium text-[#1b5e9e]">
                  {(data?.concentration.top3SharePct ?? 0).toFixed(1)}%
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              {data && data.flows.length > 0 ? (
                data.flows.map((flow, idx) => {
                  const active = selectedFlow?.id === flow.id;
                  return (
                    <button
                      key={flow.id}
                      type="button"
                      onClick={() => setSelectedFlow(flow)}
                      className={`w-full rounded-xl border p-3 text-left transition-all duration-200 ${
                        active
                          ? "border-[#1b5e9e]/50 bg-sky-50/60 shadow-xs"
                          : "border-transparent bg-slate-50/70 hover:bg-slate-100/80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-400">
                            {idx + 1}.
                          </span>
                          <span className="text-sm font-medium text-slate-900">
                            {flow.partnerName}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {flow.partnerIso3}
                          </span>
                        </div>
                        <div className="text-right text-xs">
                          <span className="text-slate-600">
                            {formatCompactUsd(flow.metricValue)}
                          </span>
                          <span className="ml-2 font-medium text-[#1b5e9e]">
                            {flow.sharePct.toFixed(1)}%
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ease-out ${
                            direction === "imports"
                              ? "bg-[#b85c2d]"
                              : "bg-[#1b5e9e]"
                          }`}
                          style={{
                            width: `${Math.max(2, Math.min(100, flow.sharePct))}%`,
                          }}
                        />
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
                  {isLoading ? (
                    "Loading verified UN Comtrade corridors..."
                  ) : direction === "exports" ? (
                    <>
                      No outbound tracked {data?.commodity.shortLabel ?? ""} flows
                      found where{" "}
                      <span className="font-medium text-slate-900">{focusName}</span>{" "}
                      appears among top partners of the 10 tracked reporters.
                      Switch to{" "}
                      <button
                        type="button"
                        onClick={() => setDirection("imports")}
                        className="font-medium text-[#1b5e9e] underline"
                      >
                        Imports
                      </button>{" "}
                      or select{" "}
                      <span className="font-medium text-slate-900">
                        All resources
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      No verified import flows stored for{" "}
                      <span className="font-medium text-slate-900">{focusName}</span>{" "}
                      in{" "}
                      <span className="font-medium text-slate-900">
                        {data?.commodity.label ?? hsCode}
                      </span>
                      .
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 text-xs leading-relaxed text-slate-500 shadow-xs">
            <div className="font-medium text-slate-700">About these numbers</div>
            <p className="mt-1">
              Trade figures reflect official annual reports from UN Comtrade
              (2023). Percentages show each partner&apos;s share within the top
              tracked partners, and chokepoint pins reference U.S. EIA corridors.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
