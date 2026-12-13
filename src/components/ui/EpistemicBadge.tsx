import type { EpistemicStatus } from "@/types/kosmos";

const STATUS_STYLES: Record<
  EpistemicStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  verified_fact: {
    label: "Verified fact",
    dotClass: "bg-emerald-500",
    badgeClass: "border-emerald-200/80 bg-emerald-50/90 text-emerald-800",
  },
  corroborated_report: {
    label: "Corroborated report",
    dotClass: "bg-sky-500",
    badgeClass: "border-sky-200/80 bg-sky-50/90 text-sky-800",
  },
  unverified_report: {
    label: "Reported signal",
    dotClass: "bg-slate-400",
    badgeClass: "border-slate-200 bg-slate-100/90 text-slate-700",
  },
  analysis: {
    label: "Editorial analysis",
    dotClass: "bg-amber-500",
    badgeClass: "border-amber-200/80 bg-amber-50/90 text-amber-800",
  },
};

export function EpistemicBadge({ status }: { status: EpistemicStatus }) {
  const style = STATUS_STYLES[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-normal tracking-normal ${style.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
      {style.label}
    </span>
  );
}
