import { NextRequest, NextResponse } from "next/server";
import { getAvailableCouponsServer } from "@/lib/commerce/coupon-validator";
import { consumeRateLimit, getClientIp } from "@/lib/security/rate-limit";

const MAX_PER_WINDOW = 60;
const WINDOW_MS = 10 * 60 * 1000;

/** Returns a 429 response when this IP has exceeded the limit, otherwise null. */
async function rateLimited(req: NextRequest): Promise<NextResponse | null> {
  const wait = await consumeRateLimit(`coupon-available:${getClientIp(req.headers)}`, MAX_PER_WINDOW, WINDOW_MS);
  if (wait <= 0) return null;
  return NextResponse.json(
    { success: false, error: "Too many requests. Please try again later." },
    { status: 429, headers: { "Retry-After": String(wait) } }
  );
}

export async function GET(req: NextRequest) {
  try {
    const limited = await rateLimited(req);
    if (limited) return limited;

    const { searchParams } = new URL(req.url);
    const brandParam = searchParams.get("brand");
    const subtotalParam = searchParams.get("subtotal") || searchParams.get("subtotalInr");
    const itemsParam = searchParams.get("items");

    const brand: "personal" | "suraksha" = brandParam === "suraksha" ? "suraksha" : "personal";
    const subtotalInr = Number(subtotalParam) || 0;

    let items: any[] = [];
    if (itemsParam) {
      try {
        const parsed = JSON.parse(itemsParam);
        if (Array.isArray(parsed)) items = parsed;
      } catch {}
    }

    const coupons = await getAvailableCouponsServer({
      brand,
      subtotalInr,
      items,
    });

    return NextResponse.json({
      success: true,
      brand,
      count: coupons.length,
      coupons,
    });
  } catch (error: unknown) {
    console.error("[Coupons] available-offers error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch available coupons.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const limited = await rateLimited(req);
    if (limited) return limited;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }
    const brand: "personal" | "suraksha" = body.brand === "suraksha" ? "suraksha" : "personal";
    const subtotalInr = Number(body.subtotalInr || body.subtotal) || 0;
    const items = Array.isArray(body.items) ? body.items : [];

    const coupons = await getAvailableCouponsServer({
      brand,
      subtotalInr,
      items,
    });

    return NextResponse.json({
      success: true,
      brand,
      count: coupons.length,
      coupons,
    });
  } catch (error: unknown) {
    console.error("[Coupons] available-offers error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch available coupons.",
      },
      { status: 500 }
    );
  }
}
