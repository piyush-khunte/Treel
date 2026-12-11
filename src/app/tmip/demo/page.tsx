"use client";

import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ArrowRight, Calendar, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useRef, useState } from "react";
import { HoneypotField } from "@/components/forms/honeypot-field";
import { isValidEmail } from "@/lib/validation/email";

export default function TMIPDemoPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    fullName: "",
    workEmail: "",
    company: "",
    role: "Fleet Operations Director",
    fleetSize: "25-100",
    vehicleType: "Heavy Commercial",
    tms: "",
    region: "India (West)",
    timeSlot: "Morning IST",
    context: ""
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const honeypotRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage("");

    if (!isValidEmail(formData.workEmail)) {
      setErrorMessage("Please enter a valid work email address, for example you@company.com.");
      document.getElementById("workEmail")?.focus();
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/tmip/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: formData.fullName,
          workEmail: formData.workEmail,
          company: formData.company,
          role: formData.role,
          fleetSize: formData.fleetSize,
          vehicleType: formData.vehicleType,
          tms: formData.tms,
          region: formData.region,
          timeSlot: formData.timeSlot,
          context: formData.context,
          website: honeypotRef.current?.value || "",
          form_id: "tmip_demo",
          lead_source: "TMIP Demo",
          campaign_type: "tmip_demo",
          landing_page: typeof window !== "undefined" ? window.location.href : "https://treel.in/tmip/demo",
          page_path: "/tmip/demo",
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to submit demo request.");
      }

      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem("tmip_demo_submission", JSON.stringify(formData));
        } catch {
          // sessionStorage unavailable
        }
      }
      // Only campaign attribution parameters are carried over. Personal data (name, email,
      // company) must never appear in the URL, browser history or third-party tags.
      const current = new URLSearchParams(window.location.search);
      const params = new URLSearchParams();
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ad_group", "gclid", "fbclid"].forEach((key) => {
        const value = current.get(key);
        if (value) params.set(key, value);
      });
      const query = params.toString();
      router.push(query ? `/tmip/demo/scheduled?${query}` : "/tmip/demo/scheduled");
    } catch (err: any) {
      console.error("Demo submission failed:", err);
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      setErrorMessage(
        offline || err instanceof TypeError
          ? "We couldn't send your request because you appear to be offline. Your details are still here. Check your connection and try again."
          : err.message || "Failed to submit request. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative bg-[#050A17] text-[#F1F5F9] font-ibm-plex overflow-x-hidden min-h-screen">
      {/* Subtle Blueprint Grid: 60px x 60px rgba(59,130,246,0.04) */}
      <div
        className="absolute inset-0 pointer-events-none opacity-60 z-0"
        style={{
          backgroundImage: `
            linear-gradient(rgba(59, 130, 246, 0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(59, 130, 246, 0.04) 1px, transparent 1px)
          `,
          backgroundSize: "60px 60px",
        }}
      />

      {/* Hero Section */}
      <section className="relative z-10 pt-12 sm:pt-16 pb-8 sm:pb-10 border-b border-slate-400/10">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10">
          <div className="max-w-4xl space-y-4">
            <Breadcrumb
              variant="tmip"
              items={[
                { label: "TMIP", href: "/tmip" },
                { label: "Request Demo" },
              ]}
            />
            <div className="font-jetbrains text-[11px] tracking-[0.2em] uppercase text-[#3B82F6] font-medium">
              BOOK A DEMO
            </div>
            <h1 className="font-space-grotesk text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F1F5F9] leading-[1.15]">
              See TMIP on your fleet.
            </h1>
            <p className="text-[#94A3B8] text-base sm:text-xl leading-relaxed font-ibm-plex max-w-3xl">
              A 30-minute demo with a Treel solutions engineer. If the payback math does not work for you, we do not sell into it.
            </p>
          </div>
        </div>
      </section>

      {/* Form Section */}
      <section className="relative z-10 py-10 sm:py-12 lg:py-14 border-b border-slate-400/10">
        <div className="max-w-[1320px] mx-auto px-6 sm:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-7 bg-[#0B1220]/80 border border-slate-400/10 p-6 sm:p-8 rounded-[4px] shadow-xl">
              <h2 className="font-space-grotesk text-2xl sm:text-3xl font-bold text-[#F1F5F9] mb-4 sm:mb-5">
                Request a 30-Minute TMIP Demo
              </h2>

              {errorMessage && (
                <div role="alert" aria-live="assertive" className="mb-4 p-3 bg-red-950/60 border border-red-500/50 rounded text-red-300 text-xs font-mono">
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleSubmit} className="relative space-y-4 sm:space-y-5">
                <HoneypotField ref={honeypotRef} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="fullName" className="block text-xs font-jetbrains uppercase tracking-wider text-[#94A3B8] mb-1.5">
                      Full name *
                    </label>
                    <input
                      id="fullName"
                      autoComplete="name"
                      name="fullName"
                      aria-label="Full name"
                      type="text"
                      required
                      placeholder="Your name"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-[#050A17] border border-slate-400/20 rounded-[3px] text-[#F1F5F9] placeholder-slate-500 focus:outline-none focus:border-[#3B82F6] text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="workEmail" className="block text-xs font-jetbrains uppercase tracking-wider text-[#94A3B8] mb-1.5">
                      Work email *
                    </label>
                    <input
                      id="workEmail"
                      autoComplete="email"
                      name="workEmail"
                      aria-label="Work email"
                      type="email"
                      required
                      placeholder="you@company.com"
                      value={formData.workEmail}
                      onChange={(e) => setFormData({ ...formData, workEmail: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-[#050A17] border border-slate-400/20 rounded-[3px] text-[#F1F5F9] placeholder-slate-500 focus:outline-none focus:border-[#3B82F6] text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="company" className="block text-xs font-jetbrains uppercase tracking-wider text-[#94A3B8] mb-1.5">
                      Company name *
                    </label>
                    <input
                      id="company"
                      autoComplete="organization"
                      name="company"
                      aria-label="Company name"
                      type="text"
                      required
                      placeholder="Company name"
                      value={formData.company}
                      onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-[#050A17] border border-slate-400/20 rounded-[3px] text-[#F1F5F9] placeholder-slate-500 focus:outline-none focus:border-[#3B82F6] text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="role" className="block text-xs font-jetbrains uppercase tracking-wider text-[#94A3B8] mb-1.5">
                      Your role *
                    </label>
                    <select
                      id="role"
                      name="role"
                      aria-label="Your role"
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-[#050A17] border border-slate-400/20 rounded-[3px] text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6] text-sm"
                    >
                      <option>Fleet Operations Director</option>
                      <option>CFO / Finance</option>
                      <option>CTO / IT</option>
                      <option>Procurement</option>
                      <option>Founder / CEO</option>
                      <option>Head of Operations</option>
                      <option>Other</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="fleetSize" className="block text-xs font-jetbrains uppercase tracking-wider text-[#94A3B8] mb-1.5">
                      Fleet size *
                    </label>
                    <select
                      id="fleetSize"
                      name="fleetSize"
                      aria-label="Fleet size"
                      value={formData.fleetSize}
                      onChange={(e) => setFormData({ ...formData, fleetSize: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-[#050A17] border border-slate-400/20 rounded-[3px] text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6] text-sm"
                    >
                      <option>Under 25 vehicles</option>
                      <option>25-100 vehicles</option>
                      <option>100-500 vehicles</option>
                      <option>500-2000 vehicles</option>
                      <option>2000+ vehicles</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="vehicleType" className="block text-xs font-jetbrains uppercase tracking-wider text-[#94A3B8] mb-1.5">
                      Vehicle type *
                    </label>
                    <select
                      id="vehicleType"
                      name="vehicleType"
                      aria-label="Vehicle type"
                      value={formData.vehicleType}
                      onChange={(e) => setFormData({ ...formData, vehicleType: e.target.value })}
                      className="w-full px-3.5 py-2.5 bg-[#050A17] border border-slate-400/20 rounded-[3px] text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6] text-sm"
                    >
                      <option>Heavy Commercial</option>
                      <option>Medium Commercial</option>
                      <option>Light Commercial</option>
                      <option>Bus / Passenger Transport</option>
                      <option>Mining &amp; Construction</option>
                      <option>Mixed Fleet</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="context" className="block text-xs font-jetbrains uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    Additional context or specific goals (optional)
                  </label>
                  <textarea
                    id="context"
                    name="context"
                    aria-label="Additional context or specific goals"
                    rows={3}
                    placeholder="What are you specifically trying to solve? Any TMIP capabilities you want us to focus on?"
                    value={formData.context}
                    onChange={(e) => setFormData({ ...formData, context: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-[#050A17] border border-slate-400/20 rounded-[3px] text-[#F1F5F9] placeholder-slate-500 focus:outline-none focus:border-[#3B82F6] text-sm resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 rounded-[3px] font-space-grotesk font-bold text-sm bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? "Submitting..." : "Book a 30-Minute Demo"} <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="bg-[#0B1220]/80 border border-slate-400/10 p-6 sm:p-7 rounded-[4px] space-y-4">
                <h3 className="font-space-grotesk text-xl font-bold text-[#F1F5F9]">What happens next?</h3>
                <div className="space-y-3.5">
                  <div className="flex items-start gap-3.5">
                    <div className="p-2 rounded-[3px] bg-blue-500/10 text-[#3B82F6] mt-0.5">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-[#F1F5F9]">1. Fast response</h4>
                      <p className="text-xs text-[#94A3B8] font-ibm-plex mt-0.5">A Treel solutions engineer reviews your fleet details and gets back to you to schedule a meeting.</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3.5">
                    <div className="p-2 rounded-[3px] bg-blue-500/10 text-[#3B82F6] mt-0.5">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm text-[#F1F5F9]">2. 30-minute tailored walkthrough</h4>
                      <p className="text-xs text-[#94A3B8] font-ibm-plex mt-0.5">We show live TMIP telemetry, the Vehicle Digital Twin, and simulated metrics for your specific vehicle types.</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
