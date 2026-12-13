import Link from "next/link";
import { CORE_MODULES } from "@/lib/data/platform-data";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-slate-200/80 bg-white text-slate-600">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="space-y-2 md:col-span-5">
            <p className="font-serif text-xl font-normal text-slate-900">
              Kosmos
            </p>
            <p className="font-serif text-sm italic text-[#1b5e9e]">
              Understand the world. Connect the dots.
            </p>
            <p className="max-w-md text-xs leading-relaxed text-slate-500">
              An open geopolitical exploration atlas built on verified public
              and multilateral data, preserving original links and separating
              proven records from commentary.
            </p>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-xs font-medium text-slate-500">
              Explore modules
            </h3>
            <ul className="mt-3 space-y-2">
              {CORE_MODULES.map((mod) => (
                <li key={mod.id}>
                  <Link
                    href={mod.href}
                    className="inline-flex items-center gap-2 text-xs text-slate-700 transition-colors hover:text-[#1b5e9e]"
                  >
                    <span className="font-normal text-slate-900">
                      {mod.name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      — {mod.tagline}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-medium text-slate-500">
              Data &amp; cartography
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-slate-500">
              <li>
                <Link
                  href="/methodology"
                  className="text-[#1b5e9e] transition-colors hover:underline"
                >
                  Data principles &amp; licensing
                </Link>
              </li>
              <li>Imagery: Esri World Imagery &amp; Natural Earth</li>
              <li>Sources: UN Comtrade, World Bank, OWID, GDELT, UN News</li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-slate-100 pt-5 text-[11px] text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <span>Kosmos global exploration atlas</span>
          <span>
            Verified public data · Demo preview pins marked clearly
          </span>
        </div>
      </div>
    </footer>
  );
}
