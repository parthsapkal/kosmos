"use client";

import {
  ArrowUpRight,
  BookOpen,
  Globe2,
  Radar,
  Shield,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { EpistemicBadge } from "@/components/ui/EpistemicBadge";
import { SourceAttribution } from "@/components/ui/SourceAttribution";
import {
  MULTILATERAL_BLOCS,
  POWERMAP_DOMAINS,
} from "@/lib/data/powermap-blocs";
import type { CountryIndicatorDto } from "@/lib/queries/dependencies-dto";
import type {
  PowerMapDomain,
  PowerMapQueryResult,
  PowerMapRelationDto,
} from "@/lib/queries/powermap-dto";
import { PowerMapCanvas } from "./PowerMapCanvas";

function formatCompactUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "$0";
  if (amount >= 1e12) return `$${(amount / 1e12).toFixed(2)}T`;
  if (amount >= 1e9) return `$${(amount / 1e9).toFixed(2)}B`;
  if (amount >= 1e6) return `$${(amount / 1e6).toFixed(1)}M`;
  return `$${amount.toFixed(0)}`;
}

function formatCapacityValue(ind: CountryIndicatorDto): string {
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
  return `${ind.metricValue}`;
}

const DOMAIN_BADGE_STYLES: Record<PowerMapDomain, string> = {
  alliance: "border-emerald-200 bg-emerald-50 text-emerald-800",
  treaty: "border-sky-200 bg-sky-50 text-sky-800",
  diplomatic: "border-amber-200 bg-amber-50 text-amber-800",
  sanction: "border-rose-200 bg-rose-50 text-rose-800",
};

const DOMAIN_LABELS: Record<PowerMapDomain, string> = {
  alliance: "Defense alliance",
  treaty: "Treaty or pact",
  diplomatic: "Diplomatic compact",
  sanction: "Sanctions",
};

export function PowerMapClient() {
  const searchParams = useSearchParams();
  const initialCountry = (searchParams.get("country") ?? "USA").toUpperCase();
  const initialBloc = searchParams.get("bloc") ?? "all";

  const [country, setCountry] = useState(
    /^[A-Z]{3}$/.test(initialCountry) ? initialCountry : "USA"
  );
  const [domain, setDomain] = useState<"all" | PowerMapDomain>("all");
  const [bloc, setBloc] = useState(initialBloc);

  const [data, setData] = useState<PowerMapQueryResult | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedRelation, setSelectedRelation] =
    useState<PowerMapRelationDto | null>(null);

  const queryKey = `${country}:${domain}:${bloc}`;
  const isLoading = loadedKey !== queryKey;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      country,
      domain,
      bloc,
      limit: "50",
    });

    fetch(`/api/powermap?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errJson?.error ?? `PowerMap request failed (${res.status})`
          );
        }
        return (await res.json()) as PowerMapQueryResult;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setSelectedRelation(payload.relations[0] ?? null);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to load PowerMap data."
        );
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(queryKey);
      });

    return () => {
      cancelled = true;
    };
  }, [country, domain, bloc, queryKey]);

  const focusName = data?.focusCountry?.name ?? country;
  const countriesList =
    data?.availableCountries && data.availableCountries.length > 0
      ? data.availableCountries
      : [{ iso3: country, name: focusName }];

  const capacityOrder = [
    "NY.GDP.MKTP.CD",
    "NE.TRD.GNFS.ZS",
    "OWID.PRIMARY_ENERGY_TWH",
    "EG.IMP.CONS.ZS",
  ];
  const orderedCapacity = [...(data?.structuralCapacity ?? [])].sort((a, b) => {
    const ai = capacityOrder.indexOf(a.indicatorCode);
    const bi = capacityOrder.indexOf(b.indicatorCode);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  return (
    <div className="kosmos-fade-up mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-[#147463]">
              Alliances &amp; treaties · PowerMap
            </span>
            <EpistemicBadge status="verified_fact" />
          </div>
          <h1 className="mt-1.5 font-serif text-3xl font-normal tracking-tight text-slate-900 sm:text-4xl">
            Who is allied with whom
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Explore formal defense alliances, international blocs like NATO and
            BRICS+, trade pacts, and verified national scale grounded in
            official charters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dependencies?country=${country}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#1b5e9e]/40 hover:text-[#1b5e9e]"
          >
            <Globe2 className="h-3.5 w-3.5 text-[#1b5e9e]" />
            Trade &amp; energy
          </Link>
          <Link
            href={`/geopulse?country=${country}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#b85c2d]/40 hover:text-[#b85c2d]"
          >
            <Radar className="h-3.5 w-3.5 text-[#b85c2d]" />
            Live events
          </Link>
          <Link
            href={`/explained?country=${country}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#147463]/40 hover:text-[#147463]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#147463]" />
            Briefings
          </Link>
        </div>
      </div>

      {/* Controls */}
      <section className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-3">
            <label
              htmlFor="powermap-country-select"
              className="block text-xs font-medium text-slate-500"
            >
              Country
            </label>
            <select
              id="powermap-country-select"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setBloc("all");
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm text-slate-900 transition-colors focus:border-[#147463] focus:bg-white focus:outline-none"
            >
              {countriesList.map((c) => (
                <option key={c.iso3} value={c.iso3}>
                  {c.name} ({c.iso3})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-5">
            <span className="block text-xs font-medium text-slate-500">
              International bloc
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setBloc("all")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                  bloc === "all"
                    ? "bg-[#147463] text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                }`}
              >
                Country ties ({country})
              </button>
              {MULTILATERAL_BLOCS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBloc(b.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                    bloc === b.id
                      ? "bg-[#147463] text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                  }`}
                >
                  {b.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <span className="block text-xs font-medium text-slate-500">
              Tie type
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setDomain("all")}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                  domain === "all"
                    ? "bg-[#0C2136] text-white shadow-xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                }`}
              >
                All
              </button>
              {POWERMAP_DOMAINS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDomain(d.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                    domain === d.id
                      ? "bg-[#0C2136] text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {errorMsg ? (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      ) : null}

      {/* Main Split View */}
      <section className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-normal text-slate-900">
                {data?.activeBloc
                  ? `${data.activeBloc.name} · Intra-bloc network`
                  : `${focusName} · Diplomatic & security architecture`}
              </h2>
              <p className="text-xs text-slate-500">
                {data?.activeBloc
                  ? `${data.activeBloc.memberIso3s.length} member territories · Founded ${data.activeBloc.foundedYear}`
                  : `${data?.relations.length ?? 0} verified bilateral/multilateral ties`}
              </p>
            </div>
            {isLoading ? (
              <span className="text-xs text-[#147463]">Updating map...</span>
            ) : null}
          </div>

          <PowerMapCanvas
            focusCountry={data?.focusCountry ?? null}
            activeBloc={data?.activeBloc ?? null}
            relations={data?.relations ?? []}
            selectedRelationId={selectedRelation?.id ?? null}
            onSelectRelation={setSelectedRelation}
          />

          {/* Bloc Overview Card OR Focus Country Memberships */}
          {data?.activeBloc ? (
            <div className="kosmos-card-pop rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[#147463]">
                  <Users className="h-3.5 w-3.5" />
                  {data.activeBloc.category} · Est. {data.activeBloc.foundedYear}
                </div>
                <SourceAttribution
                  sourceName={data.activeBloc.charterLabel}
                  url={data.activeBloc.charterUrl}
                />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {data.activeBloc.summary}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {data.activeBloc.memberIso3s.map((iso) => (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      setCountry(iso);
                      setBloc("all");
                    }}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#147463] hover:text-[#147463]"
                  >
                    {iso}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  {focusName} · Group memberships &amp; seats
                </span>
                <span className="text-[11px] text-slate-400">
                  Click any bloc to highlight members
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {data && data.focusBlocs.length > 0 ? (
                  data.focusBlocs.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBloc(b.id)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-xs font-medium text-emerald-800 transition-transform hover:-translate-y-0.5 hover:bg-emerald-100"
                    >
                      <Shield className="h-3 w-3 text-emerald-600" />
                      {b.shortLabel}
                    </button>
                  ))
                ) : (
                  <span className="text-xs text-slate-500">
                    Not a member of the 7 tracked multilateral blocs above.
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Structural Capacity Indicators */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            {orderedCapacity.map((ind) => (
              <div
                key={ind.indicatorCode}
                className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{ind.indicatorName}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">
                    {ind.periodYear}
                  </span>
                </div>
                <div className="mt-1.5 font-serif text-2xl font-normal text-slate-900">
                  {formatCapacityValue(ind)}
                </div>
                <div className="mt-2.5 border-t border-slate-100 pt-2">
                  <SourceAttribution
                    sourceName={ind.sourceName}
                    url={ind.originalUrl ?? undefined}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Verified Relationship Ledger */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-serif text-lg font-normal text-slate-900">
                  Treaty &amp; diplomatic ledger
                </h3>
                <p className="text-xs text-slate-500">
                  Official treaties, defense pacts &amp; sanctions
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {data?.relations.length ?? 0} ties
              </span>
            </div>

            <div className="mt-4 max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
              {data && data.relations.length > 0 ? (
                data.relations.map((rel) => {
                  const active = selectedRelation?.id === rel.id;
                  return (
                    <div
                      key={rel.id}
                      onClick={() => setSelectedRelation(rel)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          setSelectedRelation(rel);
                        }
                      }}
                      className={`cursor-pointer rounded-xl border p-3.5 transition-all duration-200 ${
                        active
                          ? "border-[#147463]/50 bg-emerald-50/50 shadow-xs"
                          : "border-transparent bg-slate-50/80 hover:bg-slate-100/80"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-900">
                          {rel.sourceIso3}{" "}
                          {rel.directionality === "bidirectional" ? "↔" : "→"}{" "}
                          {rel.targetIso3}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                            DOMAIN_BADGE_STYLES[rel.domain]
                          }`}
                        >
                          {DOMAIN_LABELS[rel.domain]}
                        </span>
                      </div>

                      <p className="mt-1.5 text-sm font-medium text-slate-800">
                        {rel.relationshipType}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>
                          {rel.sourceName} &amp; {rel.targetName}
                          {rel.sinceYear ? ` · Since ${rel.sinceYear}` : ""}
                        </span>
                        {rel.originalUrl ? (
                          <a
                            href={rel.originalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 font-medium text-[#1b5e9e] hover:underline"
                          >
                            {rel.sourceNameAttribution}
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                  {isLoading
                    ? "Loading treaty & alliance records..."
                    : "No matching relationships found for the active filter."}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
