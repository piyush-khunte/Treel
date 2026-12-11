import { NextRequest, NextResponse } from "next/server";
import { guardLeadSubmission } from "@/lib/security/lead-guard";
import { registerWarrantySubmission } from "@/lib/content/warranty-storage";
import { isSesConfigured, sendWarrantyRegistrationConfirmationEmail } from "@/lib/integrations";

/** Returns the trimmed string, or "" for anything that is not a string (never throws). */
function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: "Invalid request payload format." },
        { status: 400 }
      );
    }

    // Per-IP rate limit + honeypot: this route sends email from Treel's domain.
    const blocked = await guardLeadSubmission("warranty-register", req.headers, body);
    if (blocked) return blocked;

    const orderId = str(body.orderId) || str(body.order_id);
    const customerEmail = (str(body.customerEmail) || str(body.email)).toLowerCase();
    const customerName = str(body.customerName) || str(body.name);
    const customerPhone = str(body.customerPhone) || str(body.phone);
    const productName = str(body.productName) || str(body.product);

    // 1. Validation
    if (!orderId) {
      return NextResponse.json(
        { success: false, error: "Order ID is required." },
        { status: 400 }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!customerEmail || !emailRegex.test(customerEmail)) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (
      orderId.length > 64 ||
      customerEmail.length > 254 ||
      customerName.length > 120 ||
      customerPhone.length > 20 ||
      productName.length > 200
    ) {
      return NextResponse.json(
        { success: false, error: "Some fields are too long. Please check your details and try again." },
        { status: 400 }
      );
    }

    // 2. Verification (server-side, fail closed) + database persistence
    const res = await registerWarrantySubmission({
      orderId,
      customerEmail,
      customerName: customerName || undefined,
      customerPhone: customerPhone || undefined,
      productName: productName || "Personal TPMS (4-Tyre Kit)",
    });

    if (res.unverified) {
      return NextResponse.json(
        { success: false, verified: false, error: res.error },
        { status: 422 }
      );
    }

    if (!res.success || !res.data) {
      return NextResponse.json(
        { success: false, error: "We couldn't save your warranty registration. Please try again." },
        { status: 500 }
      );
    }

    // 3. Dispatch confirmation email only after the record was actually saved
    if (isSesConfigured() && !res.isDuplicate) {
      try {
        await sendWarrantyRegistrationConfirmationEmail({
          registrationId: res.data.registrationId,
          orderId: res.data.orderId,
          customerName: res.data.customerName || customerName || "Customer",
          customerEmail: res.data.customerEmail,
          customerPhone: res.data.customerPhone || customerPhone,
          productName: res.data.productName || productName || "Personal TPMS",
        });
      } catch (mailErr) {
        console.warn("[Warranty Registration] Confirmation email error:", mailErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: res.data,
      isDuplicate: res.isDuplicate || false,
      message: res.isDuplicate
        ? "This order has already been registered."
        : "Warranty registered successfully.",
    });
  } catch (err) {
    console.error("[Warranty Register Route] error:", err);
    return NextResponse.json(
      { success: false, error: "Something went wrong while registering your warranty. Please try again." },
      { status: 500 }
    );
  }
}
