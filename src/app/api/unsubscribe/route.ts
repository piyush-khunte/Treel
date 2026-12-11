import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { unsubscribeByTokenOrEmail, getSubscriberByToken } from "@/lib/content/subscriber-storage";
import { consumeRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { isValidEmail, normalizeEmail } from "@/lib/validation/email";

/**
 * Email preference / unsubscribe handler.
 *
 * Security rules (TREEL-QA-005):
 * - GET never changes data (mail link scanners prefetch GET URLs). The /unsubscribe page posts here.
 * - Opting OUT is allowed with the email alone, so every email (including ones sent without a
 *   personal token) keeps a working unsubscribe link.
 * - This endpoint can only ever REMOVE marketing consent. It never sets marketing_consent to true.
 * - Responses are identical whether or not the address is on file and never include the
 *   subscriber record or its token.
 */

const KNOWN_PREFERENCES = ["product_updates", "insights", "whitepapers", "events", "marketing"] as const;
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

function sanitizePreferences(input: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!input || typeof input !== "object") return out;
  for (const key of KNOWN_PREFERENCES) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value === "boolean") out[key] = value;
  }
  return out;
}

export async function GET() {
  return NextResponse.json(
    { success: false, error: "Please use the unsubscribe page to update your email preferences." },
    { status: 405, headers: { Allow: "POST" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const wait = await consumeRateLimit(`unsubscribe:${getClientIp(req.headers)}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
    if (wait > 0) {
      return NextResponse.json(
        { success: false, error: `Too many requests. Please try again in ${Math.ceil(wait / 60)} minute(s).` },
        { status: 429, headers: { "Retry-After": String(wait) } }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Invalid request payload." }, { status: 400 });
    }

    const token = typeof body.token === "string" ? body.token.trim().slice(0, 200) : "";
    let email = normalizeEmail(body.email);
    const unsubscribeAll = body.unsubscribeAll !== false;
    const preferences = sanitizePreferences(body.preferences);

    // A token identifies the subscriber; it overrides any email typed into the form.
    if (token) {
      const existingSub = await getSubscriberByToken(token);
      if (existingSub?.email) email = normalizeEmail(existingSub.email);
    }

    if (!email) {
      return NextResponse.json(
        { success: false, error: "Please enter the email address you want to unsubscribe." },
        { status: 400 }
      );
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ success: false, error: "Please enter a valid email address." }, { status: 400 });
    }

    // Opting out of everything, or switching off the "marketing" preference, withdraws consent.
    // Saving other preferences records them but never grants consent.
    const withdrawConsent = unsubscribeAll || preferences.marketing === false;

    if (unsubscribeAll) {
      await unsubscribeByTokenOrEmail({ token, email });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (supabaseUrl && supabaseKey) {
      const supabase = createClient(supabaseUrl, supabaseKey);

      if (withdrawConsent) {
        const { error: leadsError } = await supabase
          .from("leads")
          .update({ marketing_consent: false, unsubscribed_at: new Date().toISOString() })
          .eq("work_email", email);
        if (leadsError) console.error("[Unsubscribe] leads update failed:", leadsError.message);
      }

      const { error: consentError } = await supabase.from("consents").insert({
        email,
        consent_type: "marketing_email",
        status: unsubscribeAll ? "opt_out" : "preferences_updated",
        preferences,
        updated_at: new Date().toISOString(),
      });
      if (consentError) console.warn("[Unsubscribe] consent audit insert failed:", consentError.message);
    }

    return NextResponse.json({
      success: true,
      message: unsubscribeAll
        ? "If this address is on our mailing lists, it has been unsubscribed from all Treel marketing emails."
        : "Your email communication preferences have been saved.",
    });
  } catch (err: unknown) {
    console.error("[Unsubscribe Exception]", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { success: false, error: "Failed to update preferences. Please try again." },
      { status: 500 }
    );
  }
}
