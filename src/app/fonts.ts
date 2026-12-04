import {
  Fraunces,
  Inter,
  Space_Grotesk,
  IBM_Plex_Sans,
  JetBrains_Mono,
  Anton,
  Rubik,
  Baloo_2,
  Manrope,
} from "next/font/google";

export const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  // "optional" on the homepage fonts: a late swap re-laid out the whole page (60-80 ms CPU,
  // ~4x under Lighthouse mobile), which was the largest remaining TBT/FCP cost. A first visit on
  // a slow connection may show the metric-matched fallback; the font is cached for later pages.
  display: "optional",
  // Not preloaded: its 37 KB preload competed with the stylesheet and hero image for bandwidth.
  preload: false,
});

export const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "optional",
  // Not preloaded: preloading it competed with the hero LCP image on slow connections.
  preload: false,
});

export const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "optional",
  preload: false,
});

export const ibmPlexSans = IBM_Plex_Sans({
  weight: ["300", "400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
  preload: false,
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "optional",
  preload: false,
});

export const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
  preload: false,
});

export const rubik = Rubik({
  subsets: ["latin"],
  variable: "--font-rubik",
  display: "swap",
  preload: false,
});

export const baloo2 = Baloo_2({
  subsets: ["latin", "devanagari"],
  variable: "--font-baloo2",
  display: "swap",
  preload: false,
});

export const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
  // Not preloaded: fonts.ts is imported by the root layout, so preload:true here put a
  // 25 KB Manrope request ahead of the LCP image on every route (incl. the homepage),
  // although only the Personal section uses it.
  preload: false,
});
