"use client";

import { normalizePhone } from "@/lib/validation/phone";
import React, { useId, useRef, useState } from "react";
import { HoneypotField } from "@/components/forms/honeypot-field";
import Link from "next/link";
import { CheckCircle2, Loader2, ArrowRight, Upload } from "lucide-react";

interface RoleApplicationFormProps {
  roleTitle: string;
  roleSlug: string;
}

export function RoleApplicationForm({ roleTitle, roleSlug }: RoleApplicationFormProps) {
  const uid = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [fileName, setFileName] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const [linkedin, setLinkedin] = useState("");
  const [coverLetter, setCoverLetter] = useState("");
  const [source, setSource] = useState("");
  const [consent, setConsent] = useState(false);

  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Please enter your full name.";
    if (!email.trim()) {
      errs.email = "Please enter your email.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errs.email = "Please enter a valid email address.";
    }
    const cleanPhone = phone.replace(/\D/g, "");
    if (!cleanPhone || cleanPhone.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      errs.phone = "Please enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.";
    }
    if (!resumeFile) errs.resume = "Please attach your resume (PDF or DOCX, max 4MB).";
    if (!consent) errs.consent = "Please confirm your consent to process your application.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 4 * 1024 * 1024) {
        setErrors((prev) => ({ ...prev, resume: "File size exceeds 4MB." }));
        setFileName("");
        setResumeFile(null);
      } else {
        setFileName(file.name);
        setResumeFile(file);
        setErrors((prev) => {
          const rest = { ...prev };
          delete rest.resume;
          return rest;
        });
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError("");
    if (!validate() || !resumeFile) {
      setStatus("error");
      return;
    }

    setStatus("loading");
    try {
      const body = new FormData();
      body.append("roleSlug", roleSlug);
      body.append("name", name.trim());
      body.append("email", email.trim());
      body.append("phone", phone.replace(/\D/g, ""));
      body.append("linkedin", linkedin.trim());
      body.append("coverLetter", coverLetter.trim());
      body.append("source", source);
      body.append("consent", consent ? "true" : "false");
      body.append("website", honeypotRef.current?.value || "");
      body.append("resume", resumeFile);

      const res = await fetch("/api/careers/apply", { method: "POST", body });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setSubmitError(data?.error || "Something went wrong while submitting your application. Please try again.");
        setStatus("error");
        return;
      }
      setStatus("success");
    } catch {
      setSubmitError("Network error. Please check your connection and try again.");
      setStatus("error");
    }
  };

  if (status === "success") {
    return (
      <div className="p-8 sm:p-10 rounded-lg bg-white/[0.03] border border-white/[0.08] space-y-4">
        <div className="w-12 h-12 rounded-md bg-[#D5573B]/10 border border-[#D5573B]/20 flex items-center justify-center text-[#D5573B]">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <h3 className="font-fraunces text-2xl font-medium text-[#FAF7F2]">
          Thanks. Your application is in.
        </h3>
        <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed font-inter max-w-xl">
          We received your application for <span className="text-[#FAF7F2] font-semibold">{roleTitle}</span>. Our team will review and get back to you within two weeks. If you have questions in the meantime, reach us at{" "}
          <a href="mailto:hello@treel.in" className="text-[#D5573B] underline hover:text-[#CB4831]">
            hello@treel.in
          </a>.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="p-8 sm:p-10 rounded-lg bg-white/[0.03] border border-white/[0.08] space-y-6">
      <div className="space-y-1">
        <h3 className="font-fraunces text-2xl font-medium text-[#FAF7F2]">
          Apply for {roleTitle}
        </h3>
        <p className="text-xs sm:text-sm text-[#94A3B8] font-inter">
          Submit your details below. We respond to every applicant within two weeks.
        </p>
      </div>

      <HoneypotField ref={honeypotRef} />

      <div className="space-y-4">
        {/* Full Name */}
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-name`} className="block text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
            Full name <span className="text-[#D5573B]">*</span>
          </label>
          <input
            id={`${uid}-name`}
            autoComplete="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Priya Sharma"
            className="w-full px-4 py-3 rounded-lg bg-white/[0.05] border border-white/15 text-[#FAF7F2] placeholder-[#94A3B8]/50 text-sm focus:outline-none focus:border-[#D5573B] transition-all"
          />
          {errors.name && <p className="text-xs text-[#D5573B] font-inter">{errors.name}</p>}
        </div>

        {/* Email & Phone Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-email`} className="block text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
              Email <span className="text-[#D5573B]">*</span>
            </label>
            <input
              id={`${uid}-email`}
              autoComplete="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="priya@example.com"
              className="w-full px-4 py-3 rounded-lg bg-white/[0.05] border border-white/15 text-[#FAF7F2] placeholder-[#94A3B8]/50 text-sm focus:outline-none focus:border-[#D5573B] transition-all"
            />
            {errors.email && <p className="text-xs text-[#D5573B] font-inter">{errors.email}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${uid}-phone`} className="block text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
              Phone <span className="text-[#D5573B]">*</span>
            </label>
            <input
              id={`${uid}-phone`}
              autoComplete="tel-national"
              type="tel"
              inputMode="numeric"
              maxLength={16}
              pattern="[0-9]{10}"
              value={phone}
              onChange={(e) => {
                const val = normalizePhone(e.target.value);
                setPhone(val);
                if (errors.phone) setErrors((prev) => { const rest = { ...prev }; delete rest.phone; return rest; });
              }}
              placeholder="10-digit mobile number"
              className="w-full px-4 py-3 rounded-lg bg-white/[0.05] border border-white/15 text-[#FAF7F2] placeholder-[#94A3B8]/50 text-sm focus:outline-none focus:border-[#D5573B] transition-all"
            />
            {errors.phone && <p className="text-xs text-[#D5573B] font-inter">{errors.phone}</p>}
          </div>
        </div>

        {/* Resume upload */}
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-resume`} className="block text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
            Resume upload (PDF, DOCX, max 4MB) <span className="text-[#D5573B]">*</span>
          </label>
          <div className="relative">
            <input
              type="file"
              accept=".pdf,.docx,.doc"
              onChange={handleFileChange}
              id={`${uid}-resume`}
              className="peer sr-only"
            />
            <label
              htmlFor={`${uid}-resume`}
              className="w-full px-4 py-3 rounded-lg bg-white/[0.05] border border-dashed border-white/20 text-[#FAF7F2] text-sm flex items-center justify-between cursor-pointer hover:border-[#D5573B]/60 peer-focus-visible:border-[#D5573B] peer-focus-visible:ring-2 peer-focus-visible:ring-[#D5573B]/40 transition-colors"
            >
              <span className={fileName ? "text-[#FAF7F2]" : "text-[#94A3B8]"}>
                {fileName || "Choose file to upload (PDF or DOCX)..."}
              </span>
              <span className="px-3 py-1 rounded bg-white/10 text-xs font-mono text-[#FAF7F2] flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" /> Browse
              </span>
            </label>
          </div>
          {errors.resume && <p className="text-xs text-[#D5573B] font-inter">{errors.resume}</p>}
        </div>

        {/* LinkedIn Profile */}
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-linkedin`} className="block text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
            LinkedIn profile URL (optional)
          </label>
          <input
            id={`${uid}-linkedin`}
            type="url"
            value={linkedin}
            onChange={(e) => setLinkedin(e.target.value)}
            placeholder="https://linkedin.com/in/username"
            className="w-full px-4 py-3 rounded-lg bg-white/[0.05] border border-white/15 text-[#FAF7F2] placeholder-[#94A3B8]/50 text-sm focus:outline-none focus:border-[#D5573B] transition-all"
          />
        </div>

        {/* Cover letter or introduction */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor={`${uid}-cover`} className="block text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
              Cover letter or introduction (optional)
            </label>
            <span className="text-[10px] font-mono text-[#94A3B8]">
              {coverLetter.length}/2000
            </span>
          </div>
          <textarea
            id={`${uid}-cover`}
            value={coverLetter}
            maxLength={2000}
            rows={4}
            onChange={(e) => setCoverLetter(e.target.value)}
            placeholder="Tell us why you want to work on mobility intelligence at Treel..."
            className="w-full px-4 py-3 rounded-lg bg-white/[0.05] border border-white/15 text-[#FAF7F2] placeholder-[#94A3B8]/50 text-sm focus:outline-none focus:border-[#D5573B] transition-all resize-y"
          />
        </div>

        {/* How did you hear about this role? */}
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-source`} className="block text-xs font-mono uppercase tracking-wider text-[#94A3B8]">
            How did you hear about this role?
          </label>
          <select
            id={`${uid}-source`}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="w-full px-4 py-3 rounded-lg bg-[#182234] border border-white/15 text-[#FAF7F2] text-sm focus:outline-none focus:border-[#D5573B] transition-all cursor-pointer"
          >
            <option value="">Select an option</option>
            <option value="LinkedIn">LinkedIn</option>
            <option value="Referral">Referral</option>
            <option value="Website">Website</option>
            <option value="Other">Other</option>
          </select>
        </div>

        {/* Consent checkbox */}
        <div className="pt-2">
          <label className="flex items-start gap-3 cursor-pointer group">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 rounded bg-white/10 border-white/20 text-[#D5573B] focus:ring-[#D5573B] focus:ring-offset-0 cursor-pointer"
            />
            <span className="text-xs text-[#94A3B8] leading-relaxed group-hover:text-[#FAF7F2] transition-colors">
              I consent to Treel processing my data for this application. See{" "}
              <Link href="/privacy" className="text-[#FAF7F2] underline hover:text-[#D5573B]">
                Privacy Policy
              </Link>. <span className="text-[#D5573B]">*</span>
            </span>
          </label>
          {errors.consent && <p className="text-xs text-[#D5573B] font-inter mt-1">{errors.consent}</p>}
        </div>
      </div>

      {submitError && (
        <p role="alert" className="text-sm text-[#D5573B] font-inter">
          {submitError}
        </p>
      )}

      <div className="pt-2">
        <button
          type="submit"
          disabled={status === "loading"}
          className="w-full sm:w-auto px-7 py-3.5 rounded-[4px] bg-[#C64529] text-[#FAF7F2] font-semibold text-sm hover:bg-[#B53D23] transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-70 cursor-pointer"
        >
          {status === "loading" ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Submitting application...</span>
            </>
          ) : (
            <>
              <span>Apply now</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
