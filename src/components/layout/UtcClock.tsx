"use client";

import { useEffect, useState } from "react";

function formatUtcTimestamp(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const min = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss} UTC`;
}

export function UtcClock() {
  const [label, setLabel] = useState<string>("---- -- -- --:--:-- UTC");

  useEffect(() => {
    const update = () => setLabel(formatUtcTimestamp(new Date()));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span
      className="font-mono text-[11px] tracking-wider text-slate-400 tabular-nums"
      aria-label="Current Coordinated Universal Time"
    >
      {label}
    </span>
  );
}
