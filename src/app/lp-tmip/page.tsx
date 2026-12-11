import { DEFAULT_OG_IMAGES } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { Suspense } from "react";
import { TmipLandingPage } from "@/components/tmip/tmip-landing-page";
import "@/styles/tw-tmip.css";

/*
 * CLS (TREEL-QA-018): this landing page renders client-side (useSearchParams
 * bails out to the Suspense boundary), and its headings, buttons and metric
 * labels use Space Grotesk / JetBrains Mono. The shared instances in
 * src/app/fonts.ts are `preload: false` (to keep them off the homepage's
 * critical path), so here they were only requested once the hero had painted
 * in the fallback face, and the swap re-wrapped the large mobile <h1> and
 * pushed the lede and form down. Route-scoped instances with `preload: true`
 * emit <link rel="preload"> for this page only, so the fonts are ready before
 * the client render. They re-declare the same CSS variables the landing
 * stylesheet reads (--font-space-grotesk / --font-jetbrains-mono).
 */
const lpDisplayFont = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
  preload: true,
});

const lpMonoFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  title: "Predict Fleet Breakdowns Before They Happen: TMIP",
  description:
    "Predict breakdowns before they stop your fleet. Real-time tyre intelligence, digital twins, and predictive maintenance. Book a 30-minute TMIP demo.",
  robots: {
    index: false,
    follow: true,
  },
  alternates: {
    canonical: "https://treel.in/lp-tmip",
  },
  openGraph: {
    images: DEFAULT_OG_IMAGES,
    title: "Predict Fleet Breakdowns Before They Happen: TMIP",
    description:
      "Predict breakdowns before they stop your fleet. Real-time tyre intelligence, vehicle digital twins, and predictive maintenance for commercial fleets.",
    url: "https://treel.in/lp-tmip",
  },
};

export default function LPTmipPage() {
  return (
    <div className={`${lpDisplayFont.variable} ${lpMonoFont.variable}`}>
      <Suspense fallback={<div className="min-h-screen bg-[#050A17]" />}>
        <TmipLandingPage />
      </Suspense>
    </div>
  );
}
