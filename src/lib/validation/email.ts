/**
 * Centralized email validation for Treel forms and route handlers.
 *
 * Use this instead of inline regexes. An inline copy of the pattern once lost its
 * backslashes (`[^s@]` instead of `[^\s@]`), which silently rejected every address
 * containing the letter "s" on the TMIP demo form (TREEL-QA-001).
 *
 * Rules:
 * - local@domain.tld, no whitespace, exactly one "@", a dot in the domain part
 * - no characters that are only useful for HTML/header injection: < > " ' ` \ ( ) , ; :
 * - at most 254 characters (RFC 5321 path limit)
 */

export const EMAIL_MAX_LENGTH = 254;

export const EMAIL_REGEX = /^[^\s@<>"'`\\(),;:]+@[^\s@<>"'`\\(),;:]+\.[^\s@<>"'`\\(),;:.]{2,}$/;

export const EMAIL_ERROR_MESSAGE = "Please enter a valid email address, for example you@company.com.";

export function normalizeEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidEmail(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const email = value.trim();
  return email.length > 0 && email.length <= EMAIL_MAX_LENGTH && EMAIL_REGEX.test(email);
}
