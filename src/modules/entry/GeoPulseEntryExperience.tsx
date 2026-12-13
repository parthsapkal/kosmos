"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { GeoPulseMap } from "@/modules/geopulse/GeoPulseMap";

const EarthGlobeCanvas = dynamic(
  () => import("./EarthGlobeCanvas").then((mod) => mod.EarthGlobeCanvas),
  { ssr: false }
);

const ENTRY_SEEN_KEY = "kosmos.entry.seen.v1";

type EntryStage = "checking" | "intro" | "map";

export function GeoPulseEntryExperience() {
  const searchParams = useSearchParams();
  const hasDeepLink = Boolean(
    searchParams.get("country") || searchParams.get("event")
  );
  const replayRequested = searchParams.get("intro") === "replay";

  const [stage, setStage] = useState<EntryStage>("checking");
  const [entryConcealed, setEntryConcealed] = useState(false);
  const [settleTrigger, setSettleTrigger] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => setReducedMotion(media.matches);
    syncMotion();
    media.addEventListener("change", syncMotion);

    let alreadySeen = false;
    try {
      alreadySeen = window.localStorage.getItem(ENTRY_SEEN_KEY) === "1";
    } catch {
      alreadySeen = false;
    }

    const shouldPlay =
      replayRequested || (!hasDeepLink && !alreadySeen && !media.matches);

    const frame = requestAnimationFrame(() => {
      if (shouldPlay) {
        setEntryConcealed(true);
        setStage("intro");
      } else {
        setEntryConcealed(false);
        setStage("map");
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", syncMotion);
    };
  }, [hasDeepLink, replayRequested]);

  const markSeen = useCallback(() => {
    try {
      window.localStorage.setItem(ENTRY_SEEN_KEY, "1");
    } catch {
      // Ignore storage quota / privacy mode restrictions
    }
  }, []);

  const handleRevealMap = useCallback(() => {
    setEntryConcealed(false);
    setSettleTrigger((prev) => prev + 1);
  }, []);

  const handleComplete = useCallback(() => {
    markSeen();
    setEntryConcealed(false);
    setStage("map");
    if (replayRequested && typeof window !== "undefined") {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("intro");
      window.history.replaceState({}, "", nextUrl.toString());
    }
  }, [markSeen, replayRequested]);

  const handleSkip = useCallback(() => {
    markSeen();
    setEntryConcealed(false);
    setStage("map");
    if (replayRequested && typeof window !== "undefined") {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete("intro");
      window.history.replaceState({}, "", nextUrl.toString());
    }
  }, [markSeen, replayRequested]);

  const handleWebGLFailure = useCallback(() => {
    setEntryConcealed(false);
    setStage("map");
  }, []);

  const handleReplayIntro = useCallback(() => {
    setEntryConcealed(true);
    setStage("intro");
  }, []);

  return (
    <div className="relative flex flex-1 flex-col">
      <GeoPulseMap
        entryConcealed={stage === "checking" || entryConcealed}
        settleTrigger={settleTrigger}
        onReplayIntro={handleReplayIntro}
      />

      {stage === "intro" ? (
        <EarthGlobeCanvas
          reducedMotion={reducedMotion}
          onRevealMap={handleRevealMap}
          onComplete={handleComplete}
          onSkip={handleSkip}
          onWebGLFailure={handleWebGLFailure}
        />
      ) : null}
    </div>
  );
}
