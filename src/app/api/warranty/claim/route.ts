import { NextRequest, NextResponse } from "next/server";
import { guardLeadSubmission } from "@/lib/security/lead-guard";
import { submitWarrantyClaimSubmission } from "@/lib/content/warranty-storage";
import { isSesConfigured, sendWarrantyClaimConfirmationEmail } from "@/lib/integrations";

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
    const blocked = await guardLeadSubmission("warranty-claim", req.headers, body);
    if (blocked) return blocked;

    const orderId = str(body.orderId) || str(body.order_id);
    const customerEmail = (str(body.customerEmail) || str(body.email)).toLowerCase();
    const claimIssueType = str(body.claimIssueType) || str(body.issueType) || "Sensor not working";
    const claimDescription = str(body.claimDescription) || str(body.description) || str(body.message);
    const claimResolution = str(body.claimResolution) || str(body.resolution) || "Replacement";
    const customerName = str(body.customerName) || str(body.name);
    const customerPhone = str(body.customerPhone) || str(body.phone);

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

    if (!claimDescription) {
      return NextResponse.json(
        { success: false, error: "Please provide a brief description of the issue." },
        { status: 400 }
      );
    }

    if (
      claimDescription.length > 2000 ||
      claimIssueType.length > 120 ||
      claimResolution.length > 120 ||
      customerName.length > 120 ||
      customerPhone.length > 20 ||
      customerEmail.length > 254 ||
      orderId.length > 64
    ) {
      return NextResponse.json(
        { success: false, error: "Some fields are too long. Please shorten your description and try again." },
        { status: 400 }
      );
    }

    const res = await submitWarrantyClaimSubmission({
      orderId,
      customerEmail,
      claimIssueType,
      claimDescription,
      claimResolution,
      customerName: customerName || undefined,
      customerPhone: customerPhone || undefined,
    });

    if (res.unverified) {
      return NextResponse.json(
        { success: false, verified: false, error: res.error },
        { status: 422 }
      );
    }

    if (!res.success || !res.data) {
      return NextResponse.json(
        { success: false, error: "We couldn't record your warranty claim. Please try again." },
        { status: 500 }
      );
    }

    // Dispatch confirmation email only after the claim was actually saved
    if (isSesConfigured()) {
      try {
        await sendWarrantyClaimConfirmationEmail({
          claimId: res.data.registrationId,
          orderId: res.data.orderId,
          customerName: res.data.customerName || customerName || "Customer",
          customerEmail: res.data.customerEmail,
          customerPhone: res.data.customerPhone || customerPhone,
          claimIssueType: res.data.claimIssueType || claimIssueType,
          claimDescription: res.data.claimDescription || claimDescription,
        });
      } catch (mailErr) {
        console.warn("[Warranty Claim] Confirmation email error:", mailErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: res.data,
      claimId: res.data.registrationId,
      message: "Warranty claim submitted successfully.",
    });
  } catch (err) {
    console.error("[Warranty Claim Route] error:", err);
    return NextResponse.json(
      { success: false, error: "Something went wrong while submitting your claim. Please try again." },
      { status: 500 }
    );
  }
}

