import { NextRequest, NextResponse } from "next/server";
import { ORDER_NOT_MATCHED_MESSAGE, verifyOrderForWarranty } from "@/lib/content/warranty-storage";
import { consumeLeadRateLimit, getRequestIp } from "@/lib/security/lead-guard";

/** Returns the trimmed string, or "" for anything that is not a string (never throws). */
function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request payload." },
        { status: 400 }
      );
    }

    const orderId = str(body.orderId) || str(body.order_id);
    const email = (str(body.email) || str(body.customerEmail)).toLowerCase();

    if (!orderId) {
      return NextResponse.json(
        { success: false, error: "Please enter your Order ID." },
        { status: 400 }
      );
    }

    if (!email || !email.includes("@") || email.length > 254 || orderId.length > 64) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const wait = await consumeLeadRateLimit("warranty-verify", getRequestIp(req.headers));
    if (wait > 0) {
      return NextResponse.json(
        { success: false, error: `Too many attempts. Please try again in ${Math.ceil(wait / 60)} minute(s).` },
        { status: 429, headers: { "Retry-After": String(wait) } }
      );
    }

    const verification = await verifyOrderForWarranty(orderId, email);

    return NextResponse.json({
      success: true,
      verified: verification.verified,
      orderFound: verification.orderFound,
      // Offline purchases are not in the online order table: allow submission for manual review.
      manualReview: !verification.verified && verification.message === ORDER_NOT_MATCHED_MESSAGE,
      productTitle: verification.productTitle,
      customerName: verification.customerName,
      orderDate: verification.orderDate,
      message: verification.message,
      ...(verification.verified ? {} : { error: verification.message }),
    });
  } catch (err) {
    console.error("[Warranty Verify Route] error:", err);
    return NextResponse.json(
      { success: false, error: "Failed to verify order." },
      { status: 500 }
    );
  }
}

