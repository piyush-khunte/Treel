import { DEFAULT_OG_IMAGES } from "@/lib/seo/metadata";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { getPublishedWhitepapers, toPublicWhitepaper } from "@/lib/content/whitepapers-storage";
import { ArrowRight,Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ResearchLibrary } from "./research-client";

export const metadata: Metadata = {
  title: "Research & Whitepapers",
  description: "Treel research library: whitepapers, case studies, and technical papers on mobility intelligence, Vehicle Digital Twin, and fleet ROI. Free downloads.",
  alternates: {
    canonical: "https://treel.in/resources/research",
  },
  openGraph: {
    images: DEFAULT_OG_IMAGES,
    title: "Research & Whitepapers",
    description: "Treel research library: whitepapers, case studies, and technical papers on mobility intelligence, Vehicle Digital Twin, and fleet ROI. Free downloads.",
    url: "https://treel.in/resources/research",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const dynamic = "force-dynamic";

export default async function ResearchPage() {
  const publishedWhitepapers = (await getPublishedWhitepapers("research")).map(toPublicWhitepaper);
  return (
    <div className="space-y-0 bg-[#0F1419] text-[#FAF7F2] font-inter">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-24 pb-20 border-b border-white/10">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10">
          <div className="max-w-4xl space-y-6">
            <Breadcrumb
              variant="corporate"
              items={[
                { label: "Home", href: "/" },
                { label: "Resources", href: "/resources" },
                { label: "Research" },
              ]}
            />
            <p className="font-inter text-xs font-semibold tracking-[0.25em] uppercase text-[#D5573B]">
              RESEARCH
            </p>
            <h1 className="font-fraunces text-4xl sm:text-5xl lg:text-6xl font-medium tracking-tight text-[#FAF7F2] leading-[1.12] mb-6">
              Whitepapers, case studies, and deep-dives.
            </h1>
            <p className="text-[#94A3B8] text-lg sm:text-xl leading-relaxed font-inter max-w-3xl">
              Treel&apos;s research library. Free to download. Written for fleet operations directors, CFOs, and technical buyers who need substance, not marketing.
            </p>
          </div>
        </div>
      </section>

      {/* Main Research Library Section with Filters and Cards */}
      <section className="py-16 sm:py-20 border-b border-white/10">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10">
          <ResearchLibrary initialWhitepapers={publishedWhitepapers} />
        </div>
      </section>

      {/* CTA Band (Bottom) */}
      <section className="py-20 border-b border-white/10 relative overflow-hidden bg-white/[0.01]">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10">
          <div className="max-w-3xl space-y-6">
            <div className="w-10 h-10 rounded-md bg-[#D5573B]/10 border border-[#D5573B]/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#D5573B]" />
            </div>
            <h2 className="font-fraunces text-3xl sm:text-4xl font-medium tracking-tight text-[#FAF7F2]">
              Suggest a research topic.
            </h2>
            <p className="text-[#94A3B8] text-base sm:text-lg leading-relaxed font-inter">
              If there&apos;s a topic you&apos;d want us to research, a fleet operation question, a category analysis, a market study, let us know. Our research topics are driven by what operators actually need to know.
            </p>
            <div className="pt-2">
              <Link
                href="/contact"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-[4px] font-semibold text-sm transition-all shadow-md bg-[#C64529] text-[#FAF7F2] hover:bg-[#B53D23] focus:outline-none focus:ring-2 focus:ring-[#D5573B] focus:ring-offset-2 focus:ring-offset-[#0F1419]"
              >
                Suggest a topic
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
