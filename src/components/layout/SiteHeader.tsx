"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe2, Info, Menu, X } from "lucide-react";
import { useState } from "react";
import { UtcClock } from "./UtcClock";

const CORE_NAV_ITEMS = [
  {
    label: "Live map",
    hint: "World events",
    href: "/geopulse",
    alsoMatches: ["/"],
  },
  {
    label: "Trade & energy",
    hint: "Dependencies",
    href: "/dependencies",
  },
  {
    label: "Explainers",
    hint: "Deep briefings",
    href: "/explained",
  },
  {
    label: "Alliances",
    hint: "Treaties & blocs",
    href: "/powermap",
  },
  {
    label: "News feed",
    hint: "Event timeline",
    href: "/tracker",
  },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#081526]/90 text-white backdrop-blur-xl transition-colors">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Brand */}
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-2.5 focus:outline-none"
          onClick={() => setMobileOpen(false)}
        >
          <div className="flex h-7.5 w-7.5 items-center justify-center rounded-full border border-sky-300/25 bg-white/8 text-sky-200 transition-all duration-300 group-hover:scale-105 group-hover:border-sky-200/55 group-hover:text-white">
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2 leading-none">
            <span className="font-serif text-lg font-normal tracking-wide text-white">
              Kosmos
            </span>
            <span className="hidden text-[11px] font-normal text-sky-200/65 sm:inline">
              World atlas
            </span>
          </div>
        </Link>

        {/* Desktop 5-Module Navigation (single-line clean pills) */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/5 p-1 lg:flex"
        >
          {CORE_NAV_ITEMS.map((item) => {
            const isActive =
              pathname.startsWith(item.href) ||
              Boolean(item.alsoMatches?.includes(pathname));

            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.hint}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                  isActive
                    ? "bg-white text-[#081526] shadow-xs"
                    : "text-slate-200/90 hover:bg-white/10 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right utilities */}
        <div className="flex items-center gap-3">
          <Link
            href="/methodology"
            className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-normal transition-all duration-200 sm:inline-flex ${
              pathname.startsWith("/methodology")
                ? "border-white bg-white text-[#0C2136]"
                : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white"
            }`}
          >
            <Info className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
            <span>Sources</span>
          </Link>

          <div className="hidden xl:block">
            <UtcClock />
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-full border border-white/20 p-1.5 text-slate-100 transition-colors hover:bg-white/10 lg:hidden"
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <nav
          aria-label="Mobile navigation"
          className="kosmos-fade-up border-t border-white/10 bg-[#0F2A44] px-4 py-3 lg:hidden"
        >
          <div className="flex flex-col space-y-1">
            {CORE_NAV_ITEMS.map((item) => {
              const isActive =
                pathname.startsWith(item.href) ||
                Boolean(item.alsoMatches?.includes(pathname));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm transition-colors ${
                    isActive
                      ? "bg-white text-[#0C2136]"
                      : "text-slate-100 hover:bg-white/10"
                  }`}
                >
                  <span className="font-medium">{item.label}</span>
                  <span
                    className={`text-xs ${
                      isActive ? "text-[#1b5e9e]" : "text-sky-200/75"
                    }`}
                  >
                    {item.hint}
                  </span>
                </Link>
              );
            })}
            <Link
              href="/methodology"
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm text-slate-200 hover:bg-white/10"
            >
              <span>Data &amp; sources</span>
              <span className="text-xs text-slate-400">Methodology</span>
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
