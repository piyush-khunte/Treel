import { DEFAULT_OG_IMAGES } from "@/lib/seo/metadata";
import type { Metadata } from "next";
import { Suspense } from "react";
import { TmipLandingPage } from "@/components/tmip/tmip-landing-page";
import "@/styles/tw-tmip.css";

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
    <Suspense fallback={<div className="min-h-screen bg-[#050A17]" />}>
      <TmipLandingPage />
    </Suspense>
  );
}
