import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import fs from "fs";
import { isLocalStoreWritable, writeLocalStoreFile } from "@/lib/data/local-store-fs";
import path from "path";
import { getAdminSession } from "@/lib/admin/admin-auth";
import { guardLeadSubmission } from "@/lib/security/lead-guard";

/*
 * Storage:
 *  - Supabase `personal_reviews` is the source of truth whenever Supabase is configured
 *    (GET reads it, POST inserts into it, DELETE removes from it). Requires the columns
 *    added in supabase/migrations/20261211_personal_reviews_columns.sql.
 *  - Only when Supabase is NOT configured (local development) do we use
 *    src/lib/data/reviews-store.json instead.
 *
 * Reviews are anonymous, so new reviews are saved with verified = false: nothing here
 * checks that the reviewer bought the product. The public page still lists them; it only
 * shows the "Verified Purchase" badge when verified is true.
 */

const DELETE_TOKEN_HEADER = "x-review-delete-token";
const TABLE = "personal_reviews";
const PUBLIC_COLUMNS = "id, name, vehicle, rating, title, body, verified, media_url, media_type, created_at";

type StoredReview = {
  id: string;
  name: string;
  email: string | null;
  vehicle: string;
  stars: number;
  title: string;
  body: string;
  date: string;
  verified: boolean;
  mediaUrl: string | null;
  mediaType: "image" | "video";
  created_at: string;
  deleteTokenHash?: string;
};

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function tokenMatches(token: string, storedHash: unknown): boolean {
  if (typeof storedHash !== "string" || storedHash.length !== 64) return false;
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function formatReviewDate(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return "";
  return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Fields safe to return publicly — never email or the delete-token hash. */
function toPublicReview(r: StoredReview) {
  return {
    id: r.id,
    name: r.name,
    vehicle: r.vehicle,
    stars: r.stars,
    title: r.title,
    body: r.body,
    date: r.date,
    verified: r.verified === true,
    mediaUrl: r.mediaUrl ?? null,
    mediaType: r.mediaType ?? "image",
    created_at: r.created_at,
  };
}

/** Maps a `personal_reviews` row to the public review shape. */
function rowToPublicReview(row: any) {
  const createdAt = typeof row.created_at === "string" ? row.created_at : "";
  return {
    id: String(row.id),
    name: typeof row.name === "string" ? row.name : "Treel customer",
    vehicle: typeof row.vehicle === "string" && row.vehicle ? row.vehicle : "Personal Vehicle",
    stars: Number(row.rating) || 0,
    title: typeof row.title === "string" ? row.title : "",
    body: typeof row.body === "string" ? row.body : "",
    date: formatReviewDate(createdAt),
    verified: row.verified === true,
    mediaUrl: sanitizeMediaUrl(row.media_url),
    mediaType: row.media_type === "video" ? "video" : "image",
    created_at: createdAt,
  };
}

/** Only accept media produced by our own upload route (local path or our Supabase storage). */
function sanitizeMediaUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  if (/^\/uploads\/reviews\/[A-Za-z0-9._-]+$/.test(value)) return value;
  try {
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^['"]|['"]$/g, "");
    if (!supabaseUrl) return null;
    const u = new URL(value);
    const allowedHost = new URL(supabaseUrl).host;
    if (u.protocol === "https:" && u.host === allowedHost && u.pathname.startsWith("/storage/v1/object/public/reviews/")) {
      return u.toString();
    }
  } catch {
    // invalid URL
  }
  return null;
}

const STORE_PATH = path.join(process.cwd(), "src", "lib", "data", "reviews-store.json");

function readStoredReviews(): StoredReview[] {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error("[Reviews Route] Read store error:", err);
  }
  return [];
}

/** Returns false when the local store could not be written. */
function writeStoredReviews(reviews: StoredReview[]): boolean {
  if (!isLocalStoreWritable()) return false;
  try {
    const dir = path.dirname(STORE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    writeLocalStoreFile(STORE_PATH, JSON.stringify(reviews, null, 2));
    return isLocalStoreWritable();
  } catch (err) {
    console.error("[Reviews Route] Write store error:", err);
    return false;
  }
}

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key || url.includes("placeholder-treel") || key.includes("placeholder-key")) {
    return null;
  }

  return createClient(url, key, {
    auth: { persistSession: false },
  });
}

export async function GET() {
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from(TABLE)
        .select(PUBLIC_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return NextResponse.json({
        success: true,
        reviews: (data || []).map(rowToPublicReview),
      });
    } catch (err) {
      console.error("[Reviews Route] Supabase read failed:", err);
      return NextResponse.json(
        { success: false, error: "Reviews are temporarily unavailable.", reviews: [] },
        { status: 503 }
      );
    }
  }

  // Supabase not configured (local development): use the local JSON store.
  const stored = readStoredReviews();
  return NextResponse.json({
    success: true,
    reviews: stored.map(toPublicReview),
  });
}

export async function POST(req: NextRequest) {
  try {
    const data = await req.json().catch(() => null);

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return NextResponse.json(
        { success: false, error: "Invalid request payload" },
        { status: 400 }
      );
    }

    const blocked = await guardLeadSubmission("personal-reviews", req.headers, data);
    if (blocked) return blocked;

    const { name, email, vehicle, rating, title, review, mediaUrl, mediaType } = data;

    if (!name || typeof name !== "string" || name.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: "Name is required" },
        { status: 400 }
      );
    }

    const stars = Number(rating);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return NextResponse.json(
        { success: false, error: "A valid star rating between 1 and 5 is required" },
        { status: 400 }
      );
    }

    if (!title || typeof title !== "string" || title.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: "Review headline/title is required" },
        { status: 400 }
      );
    }

    if (!review || typeof review !== "string" || review.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: "Review description is required" },
        { status: 400 }
      );
    }

    if (name.length > 100 || title.length > 200 || review.length > 5000) {
      return NextResponse.json(
        { success: false, error: "Review is too long." },
        { status: 400 }
      );
    }

    // Secret returned only to the author so they (and nobody else) can delete it later.
    const deleteToken = crypto.randomBytes(24).toString("base64url");
    const createdAt = new Date().toISOString();

    const newReview: StoredReview = {
      id: `rev_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      name: name.trim(),
      email: typeof email === "string" && email.trim() ? email.trim().slice(0, 254) : null,
      vehicle: typeof vehicle === "string" && vehicle.trim() ? vehicle.trim().slice(0, 100) : "Personal Vehicle",
      stars,
      title: title.trim(),
      body: review.trim(),
      date: formatReviewDate(createdAt),
      // Anonymous submission: there is no purchase check, so never mark it verified.
      verified: false,
      mediaUrl: sanitizeMediaUrl(mediaUrl),
      mediaType: mediaType === "video" ? "video" : "image",
      created_at: createdAt,
      deleteTokenHash: hashToken(deleteToken),
    };

    const saveFailed = () =>
      NextResponse.json(
        { success: false, error: "We couldn't save your review right now. Please try again in a few minutes." },
        { status: 503 }
      );

    const supabase = getSupabaseClient();
    if (supabase) {
      // Source of truth: Supabase. supabase-js reports failures via `error`; it does not throw.
      const { data: inserted, error } = await supabase
        .from(TABLE)
        .insert({
          name: newReview.name,
          email: newReview.email,
          vehicle: newReview.vehicle,
          rating: newReview.stars,
          title: newReview.title,
          body: newReview.body,
          verified: false,
          media_url: newReview.mediaUrl,
          media_type: newReview.mediaType,
          delete_token_hash: newReview.deleteTokenHash,
        })
        .select(PUBLIC_COLUMNS)
        .single();

      if (error || !inserted) {
        console.error("[Reviews Route] Supabase insert failed:", error);
        return saveFailed();
      }

      return NextResponse.json(
        {
          success: true,
          message: "Thank you! Your review has been submitted successfully.",
          review: rowToPublicReview(inserted),
          deleteToken,
        },
        { status: 201 }
      );
    }

    // Supabase not configured (local development): local JSON store.
    const existing = readStoredReviews();
    if (!writeStoredReviews([newReview, ...existing])) {
      console.error("[Reviews Route] No Supabase and local store is not writable; review not saved.");
      return saveFailed();
    }

    return NextResponse.json(
      {
        success: true,
        message: "Thank you! Your review has been submitted successfully.",
        review: toPublicReview(newReview),
        deleteToken,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[Reviews Route] Submission error:", error);
    return NextResponse.json(
      { success: false, error: "An unexpected error occurred while saving your review." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get("id") || "").trim();

    if (!id || id.length > 100) {
      return NextResponse.json(
        { success: false, error: "Review ID is required to delete." },
        { status: 400 }
      );
    }

    const token = req.headers.get(DELETE_TOKEN_HEADER) || "";
    const forbidden = () =>
      NextResponse.json(
        { success: false, error: "You are not allowed to delete this review." },
        { status: 403 }
      );

    const supabase = getSupabaseClient();
    if (supabase) {
      // Only the review's author (holding its delete token) or an admin may delete it.
      const { data: row, error: readError } = await supabase
        .from(TABLE)
        .select("id, delete_token_hash")
        .eq("id", id)
        .maybeSingle();
      if (readError) {
        // Also covers ids that are not valid for the column type.
        console.warn("[Reviews Route] Supabase lookup for delete failed:", readError);
      }

      const isAuthor = Boolean(row && token && tokenMatches(token, row.delete_token_hash));
      const isAdmin = isAuthor ? false : Boolean(await getAdminSession());
      if (!isAuthor && !isAdmin) return forbidden();
      if (!row) {
        return NextResponse.json({ success: false, error: "Review not found." }, { status: 404 });
      }

      const { error: deleteError } = await supabase.from(TABLE).delete().eq("id", row.id);
      if (deleteError) {
        console.error("[Reviews Route] Supabase delete failed:", deleteError);
        return NextResponse.json(
          { success: false, error: "Failed to delete review." },
          { status: 500 }
        );
      }
    } else {
      const existing = readStoredReviews();
      const target = existing.find((r) => r.id === id);
      const isAuthor = Boolean(target && token && tokenMatches(token, target.deleteTokenHash));
      const isAdmin = isAuthor ? false : Boolean(await getAdminSession());
      if (!isAuthor && !isAdmin) return forbidden();

      if (!writeStoredReviews(existing.filter((r) => r.id !== id))) {
        return NextResponse.json(
          { success: false, error: "Failed to delete review." },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      message: "Review deleted successfully.",
      deletedId: id,
    });
  } catch (err) {
    console.error("[Reviews Route] Delete error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to delete review." },
      { status: 500 }
    );
  }
}
