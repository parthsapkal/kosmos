import { ArrowUpRight } from "lucide-react";

interface SourceAttributionProps {
  sourceName: string;
  license?: string;
  url?: string;
  timestamp?: string;
}

export function SourceAttribution({
  sourceName,
  license,
  url,
  timestamp,
}: SourceAttributionProps) {
  const content = (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
      <span className="font-medium text-[#1b5e9e]">{sourceName}</span>
      {license ? <span className="text-slate-400">· {license}</span> : null}
      {timestamp ? <span className="text-slate-500">· {timestamp}</span> : null}
      {url ? (
        <ArrowUpRight className="h-3 w-3 text-[#1b5e9e] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      ) : null}
    </span>
  );

  if (!url) {
    return content;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group inline-flex items-center transition-colors hover:underline"
    >
      {content}
    </a>
  );
}
