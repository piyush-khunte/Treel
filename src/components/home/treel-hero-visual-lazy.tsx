"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const TreelHeroVisual = dynamic(
  () => import("./treel-hero-visual").then((mod) => mod.TreelHeroVisual),
  { ssr: false }
);

/**
 * Defers loading/mounting the interactive hero carousel until first user interaction
 * or idle timeout so the Server-rendered hero LCP image paints with zero JS hydration delay.
 */
export function TreelHeroVisualLazy() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    let done = false;
    const activate = () => {
      if (done) return;
      done = true;
      setActive(true);
      cleanup();
    };
    const events: (keyof WindowEventMap)[] = [
      "scroll",
      "pointerdown",
      "pointermove",
      "keydown",
      "touchstart",
    ];
    // Long idle fallback only: mounting the carousel during the load window added
    // main-thread work to every Lighthouse run. The SSR frame above is visually identical.
    const timer = setTimeout(activate, 20000);
    const cleanup = () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, activate));
    };
    events.forEach((ev) =>
      window.addEventListener(ev, activate, { once: true, passive: true })
    );
    return cleanup;
  }, []);

  if (!active) return null;

  return (
    <div className="absolute inset-0 z-30">
      <TreelHeroVisual />
    </div>
  );
}
