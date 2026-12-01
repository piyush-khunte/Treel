"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";

interface SlideData {
  id: string;
  name: string;
  category: string;
  src: string;
  mobileSrc?: string;
  alt: string;
  href: string;
  tagline: string;
}

const SLIDES: SlideData[] = [
  {
    id: "tmip",
    name: "TMIP Enterprise",
    category: "Fleet Intelligence",
    src: "/images/home/fleet-digital-twin-desktop.webp",
    mobileSrc: "/images/home/fleet-digital-twin-mobile.webp",
    alt: "Treel TMIP: Enterprise Fleet Intelligence & Live Vehicle Digital Twin",
    href: "/tmip",
    tagline: "Every truck. A live Digital Twin.",
  },
  {
    id: "tpms",
    name: "Personal TPMS",
    category: "Bikes, Cars & OTR",
    src: "https://res.cloudinary.com/uwd11u7t/image/upload/f_auto,q_auto:good,w_650/v1792650870/Every_Tyre_Every_Road.png",
    mobileSrc: "https://res.cloudinary.com/uwd11u7t/image/upload/f_auto,q_auto:eco,w_380/v1792650870/Every_Tyre_Every_Road.png",
    alt: "Treel TPMS: Real-time Tyre Pressure Monitoring for Every Tyre and Every Road",
    href: "/personal",
    tagline: "Real-time pressure & temperature alerts",
  },
  {
    id: "suraksha",
    name: "Suraksha Fleet",
    category: "Commercial Trucks",
    src: "https://res.cloudinary.com/uwd11u7t/image/upload/f_auto,q_auto:good,w_650/v1792650870/Suraksha__Safety_in_Your_Hands.png",
    mobileSrc: "https://res.cloudinary.com/uwd11u7t/image/upload/f_auto,q_auto:eco,w_380/v1792650870/Suraksha__Safety_in_Your_Hands.png",
    alt: "Treel Suraksha: DIY Fleet & Truck Safety for India's Owner-Drivers",
    href: "/suraksha",
    tagline: "Safety that fits in a driver's hands",
  },
];

const BAR_COLORS = ["#8A3F30", "#B04A34", "#D4573A"];
const STAGGER_MS = 35;
const EASING = "cubic-bezier(0.7, 0, 0.3, 1)";

export function TreelHeroVisual() {
  const [current, setCurrent] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isClient, setIsClient] = useState(false);
  const prefersReducedMotionRef = useRef(false);

  const containerRef = useRef<HTMLAnchorElement>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);
  const isBusyRef = useRef(false);
  const currentRef = useRef(0);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  // Track client hydration and reduced-motion preference without triggering re-render
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    prefersReducedMotionRef.current = mediaQuery.matches;

    const handleMediaChange = (e: MediaQueryListEvent) => {
      prefersReducedMotionRef.current = e.matches;
    };

    mediaQuery.addEventListener("change", handleMediaChange);

    return () => {
      mediaQuery.removeEventListener("change", handleMediaChange);
    };
  }, []);

  // Web Animations helper for the backdrop and 3 thin motion lines
  // Coming in: backdrop leads with bar 0 so gaps show #11151A, not the image underneath.
  // Going out: backdrop trails the last bar so new image is revealed only after all bars pass.
  const sweep = useCallback(
    (from: string, to: string, duration: number, leaving = false): Promise<void[]> => {
      if (prefersReducedMotionRef.current) return Promise.resolve([]);

      const move = (el: HTMLElement | null, delay: number) => {
        if (!el) return Promise.resolve();
        const anim = el.animate(
          [
            { transform: `translateX(${from})` },
            { transform: `translateX(${to})` },
          ],
          {
            duration,
            delay,
            easing: EASING,
            fill: "forwards",
          }
        );
        return anim.finished.then(() => {});
      };

      const backdropDelay = leaving ? (BAR_COLORS.length - 1) * STAGGER_MS : 0;

      const promises = [
        move(backdropRef.current, backdropDelay),
        ...barRefs.current.map((bar, i) => move(bar, i * STAGGER_MS)),
      ];

      return Promise.all(promises);
    },
    []
  );

  const park = useCallback(() => {
    [backdropRef.current, ...barRefs.current].forEach((el) => {
      if (el) {
        el.style.transform = "translateX(-120%)";
        try {
          el.getAnimations().forEach((anim) => anim.cancel());
        } catch {
          // fallback
        }
      }
    });
  }, []);

  // Perform slide transition with dark backdrop + thin motion lines sweeping across
  const goToSlide = useCallback(
    async (nextIndex: number) => {
      if (isBusyRef.current || nextIndex === currentRef.current) return;
      isBusyRef.current = true;
      setIsClient(true);

      if (prefersReducedMotionRef.current) {
        setCurrent(nextIndex);
        isBusyRef.current = false;
        return;
      }

      try {
        // Step 1: Backdrop + motion lines sweep in from left (backdrop leads with bar 0)
        await sweep("-120%", "0%", 250, false);

        // Step 2: Switch image underneath while dark backdrop covers the entire visual
        setCurrent(nextIndex);
        await new Promise((r) => setTimeout(r, 60));

        // Step 3: Backdrop + motion lines sweep out to the right (backdrop trails bar 2)
        await sweep("0%", "120%", 280, true);

        // Step 4: Park backdrop & bars back off to the left
        park();
      } catch {
        park();
      } finally {
        isBusyRef.current = false;
      }
    },
    [sweep, park]
  );

  const nextSlide = useCallback(() => {
    const next = (currentRef.current + 1) % SLIDES.length;
    goToSlide(next);
  }, [goToSlide]);

  // Auto-rotation timer with visibility and pause support
  useEffect(() => {
    if (isPaused || prefersReducedMotionRef.current || !isClient) return;

    const interval = setInterval(() => {
      nextSlide();
    }, 3500);

    return () => clearInterval(interval);
  }, [isPaused, nextSlide, isClient]);

  // Activate rotation and load secondary slides on the visitor's first interaction
  // (or after a long idle fallback). Painting a new slide image on a timer during
  // page load was being recorded as a late Largest Contentful Paint (BUG-020).
  useEffect(() => {
    const events: (keyof WindowEventMap)[] = ["scroll", "pointerdown", "pointermove", "keydown", "touchstart", "wheel"];
    let done = false;
    const activate = () => {
      if (done) return;
      done = true;
      setIsClient(true);
      cleanup();
    };
    const timer = setTimeout(activate, 25000);
    const cleanup = () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, activate));
    };
    events.forEach((e) => window.addEventListener(e, activate, { once: true, passive: true }));
    return cleanup;
  }, []);

  // Visibility change handling (pause when tab is hidden)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        setIsPaused(true);
      } else {
        setIsPaused(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  const currentSlide = SLIDES[current];

  return (
    <div className="w-full max-w-[580px] xl:max-w-[620px] mx-auto flex flex-col items-center select-none">
      {/* Visual Frame Anchor Link */}
      <Link
        ref={containerRef}
        href={currentSlide.href}
        prefetch={false}
        aria-label={currentSlide.alt}
        className="group relative block w-full aspect-square overflow-hidden rounded-xl sm:rounded-2xl bg-[#11151A] border border-white/10 hover:border-[#D5573B]/50 sm:transition-all sm:duration-500 shadow-lg sm:shadow-[0_20px_50px_rgba(0,0,0,0.7),0_0_30px_rgba(213,87,59,0.06)] hover:shadow-xl sm:hover:shadow-[0_25px_60px_rgba(0,0,0,0.85),0_0_40px_rgba(213,87,59,0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5573B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0F1419]"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onFocus={() => setIsPaused(true)}
        onBlur={() => setIsPaused(false)}
      >
        {/* Subtle Ambient Radial Glow inside the card */}
        <div
          className="absolute -top-12 -right-12 w-64 h-64 rounded-full pointer-events-none opacity-40 group-hover:opacity-75 sm:transition-opacity sm:duration-500 z-[1]"
          style={{
            background:
              "radial-gradient(circle, rgba(213, 87, 59, 0.25) 0%, transparent 70%)",
          }}
          aria-hidden="true"
        />

        {/* Product Slides - Full Image Layer */}
        {SLIDES.map((slide, index) => {
          const isActive = index === current;
          // Defer mounting inactive slides until client hydration so initial paint only loads the critical LCP image
          if (index !== 0 && !isClient) return null;
          return (
            <div
              key={slide.id}
              className={`absolute inset-0 w-full h-full ${
                isClient ? "transition-all duration-500 ease-out" : ""
              } ${
                isActive
                  ? isClient
                    ? "opacity-100 scale-100 z-[2]"
                    : "opacity-100 z-[2]"
                  : "opacity-0 scale-[1.015] pointer-events-none z-[1]"
              }`}
              aria-hidden={!isActive}
            >
              <picture className="w-full h-full flex items-center justify-center">
                <source
                  media="(min-width: 641px)"
                  srcSet={slide.src}
                  width={650}
                  height={650}
                />
                <img
                  src={slide.mobileSrc || slide.src}
                  alt={slide.alt}
                  width={340}
                  height={340}
                  fetchPriority={index === 0 ? "high" : "auto"}
                  loading={index === 0 ? "eager" : "lazy"}
                  decoding={index === 0 ? "sync" : "async"}
                  className="w-full h-full object-contain sm:group-hover:scale-[1.012] sm:transition-transform sm:duration-700 sm:ease-out"
                />
              </picture>
            </div>
          );
        })}

        {/* Dark Backdrop Layer (Travels with the motion lines to prevent image showing through gaps) */}
        
          <div
            ref={backdropRef}
            className="absolute inset-0 bg-[#11151A] pointer-events-none z-[8]"
            style={{
              transform: "translateX(-120%)",
            }}
            aria-hidden="true"
          />


        {/* Three Thin Treel Motion Lines (Overlay Layer - Visually Refined) */}
        
          <div
            className="absolute inset-0 flex flex-col justify-center items-center gap-5 sm:gap-7 lg:gap-8 pointer-events-none z-10 overflow-hidden"
            aria-hidden="true"
          >
            {BAR_COLORS.map((color, index) => (
              <div
                key={index}
                ref={(el) => {
                  barRefs.current[index] = el;
                }}
                className="w-[76%] sm:w-[78%] xl:w-[80%] h-[32px] sm:h-[38px] xl:h-[42px] rounded-[4px]"
                style={{
                  backgroundColor: color,
                  transform: "translateX(-120%)",
                  boxShadow: `0 0 18px ${color}80, 0 3px 10px rgba(0,0,0,0.5)`,
                }}
              />
            ))}
          </div>


        {/* Subtle Interactive Hover Highlight Ring */}
        <div
          className="absolute inset-0 rounded-xl sm:rounded-2xl ring-1 ring-inset ring-white/10 group-hover:ring-[#D5573B]/30 pointer-events-none z-20 sm:transition-all sm:duration-300"
          aria-hidden="true"
        />
      </Link>

      {/* Micro-indicators & Product Fast-Switching Bar */}
      <div
        className="w-full mt-4 sm:mt-5 flex items-center justify-between px-1"
        role="tablist"
        aria-label="Product ecosystem selector"
      >
        <div className="flex items-center gap-2 sm:gap-3 w-full">
          {SLIDES.map((slide, index) => {
            const isActive = index === current;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Show ${slide.name}`}
                onClick={() => goToSlide(index)}
                onMouseEnter={() => setIsPaused(true)}
                onMouseLeave={() => setIsPaused(false)}
                className={`group flex-1 text-left py-2 px-2.5 sm:px-3 rounded-lg border transition-all duration-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D5573B] ${
                  isActive
                    ? "bg-white/[0.07] border-[#D5573B]/50 shadow-[0_4px_16px_rgba(0,0,0,0.4)]"
                    : "bg-white/[0.02] border-white/5 hover:bg-white/[0.04] hover:border-white/10"
                }`}
              >
                {/* Progress pill line */}
                <div className="h-[2.5px] w-full rounded-full bg-white/10 mb-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isActive
                        ? "bg-[#D5573B] w-full shadow-[0_0_8px_#D5573B]"
                        : "w-0 group-hover:w-1/3 bg-white/30"
                    }`}
                  />
                </div>
                {/* Text summary */}
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-jetbrains font-mono text-[10px] sm:text-[11px] font-medium tracking-wide truncate transition-colors duration-200 ${
                      isActive
                        ? "text-[#FAF7F2] font-semibold"
                        : "text-[#94A3B8] group-hover:text-[#CBD5E1]"
                    }`}
                  >
                    {slide.name}
                  </span>
                  <span
                    className={`text-[9px] font-mono transition-opacity duration-200 ${
                      isActive ? "text-[#D5573B] opacity-100" : "opacity-0"
                    }`}
                  >
                    ↗
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default TreelHeroVisual;
