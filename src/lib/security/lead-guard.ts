/**
 * Spam protection for public forms.
 *
 * 1. Honeypot: forms render a visually hidden "website" field that humans never fill.
 *    Bots that fill every input are given a fake success response and nothing is stored.
 * 2. Per-IP rate limit: at most MAX_PER_WINDOW submissions per form route per IP in WINDOW_MS.
 *
 * Counters use the shared store in ./rate-limit (Redis when configured, memory otherwise),
 * and the client IP comes from platform-set headers, not the spoofable first X-Forwarded-For hop.
 */
import { NextResponse } from "next/server";
import { consumeRateLimit, getClientIp } from "./rate-limit";

export const HONEYPOT_FIELD = "website";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 8;

export function getRequestIp(headers: Headers): string {
  return getClientIp(headers);
}

/** Returns seconds to wait if the IP exceeded the limit for this route, otherwise 0 (and records the hit). */
export async function consumeLeadRateLimit(route: string, ip: string): Promise<number> {
  return consumeRateLimit(`lead:${route}:${ip}`, MAX_PER_WINDOW, WINDOW_MS);
}

export function isHoneypotFilled(body: Record<string, unknown> | null | undefined): boolean {
  if (!body) return false;
  const value = body[HONEYPOT_FIELD];
  return typeof value === "string" && value.trim().length > 0;
}

/** Free-text fields may be long; every other string field (name, email, phone, UTM...) is short. */
const LONG_TEXT_FIELDS = new Set(["message", "description", "context", "comments", "details", "query", "notes", "coverLetter", "cover_letter"]);
const MAX_LONG_TEXT = 10000;
const MAX_SHORT_TEXT = 2000;

/** Returns the name of the first string field that exceeds its length limit, or null. */
export function findOversizedField(body: Record<string, unknown> | null | undefined): string | null {
  if (!body) return null;
  for (const [key, value] of Object.entries(body)) {
    if (typeof value !== "string") continue;
    const limit = LONG_TEXT_FIELDS.has(key) ? MAX_LONG_TEXT : MAX_SHORT_TEXT;
    if (value.length > limit) return key;
  }
  return null;
}

/**
 * Runs the honeypot, field-length and rate-limit checks. Returns a response to send back immediately when the request
 * should not be processed, or null when it may continue.
 */
export async function guardLeadSubmission(
  route: string,
  headers: Headers,
  body: Record<string, unknown> | null | undefined
): Promise<NextResponse | null> {
  if (isHoneypotFilled(body)) {
    // Pretend success so automated submitters get no signal.
    return NextResponse.json({ success: true });
  }
  const oversized = findOversizedField(body);
  if (oversized) {
    return NextResponse.json(
      { success: false, error: "One of the fields is too long. Please shorten your entry and try again." },
      { status: 400 }
    );
  }
  const wait = await consumeLeadRateLimit(route, getRequestIp(headers));
  if (wait > 0) {
    return NextResponse.json(
      {
        success: false,
        error: `Too many submissions from your network. Please try again in ${Math.ceil(wait / 60)} minute(s) or call 1800 833 0233.`,
      },
      { status: 429, headers: { "Retry-After": String(wait) } }
    );
  }
  return null;
}
