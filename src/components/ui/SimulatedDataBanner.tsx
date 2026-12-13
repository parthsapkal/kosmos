import { FlaskConical } from "lucide-react";

interface SimulatedDataBannerProps {
  label?: string;
  description: string;
}

export function SimulatedDataBanner({
  label = "Simulated Preview Data",
  description,
}: SimulatedDataBannerProps) {
  return (
    <div className="flex items-start gap-2.5 rounded-sm border border-[#D4A359]/30 bg-[#D4A359]/[0.07] px-3 py-2 text-xs text-slate-300">
      <FlaskConical
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D4A359]"
        aria-hidden="true"
      />
      <p className="leading-relaxed">
        <span className="mr-2 font-mono text-[11px] font-medium uppercase tracking-wider text-[#E5BD7E]">
          {label}
        </span>
        {description}
      </p>
    </div>
  );
}
