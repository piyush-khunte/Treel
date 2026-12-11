import { NextRequest, NextResponse } from "next/server";
import { isValidEmail } from "@/lib/validation/email";
import { escapeHtml } from "@/lib/security/escape-html";
import { guardLeadSubmission } from "@/lib/security/lead-guard";
import { createClient } from "@supabase/supabase-js";
import { isSesConfigured, sendEmail, sendTmipLeadConfirmationEmail } from "@/lib/integrations";

// Server-side in-memory idempotency cache (prevents rapid double-clicks within 30s)
const recentSubmissions = new Map<string, number>();

function isDuplicateSubmission(key: string, windowMs = 30000): boolean {
  const now = Date.now();
  // Clean up entries older than 2 minutes
  for (const [k, timestamp] of recentSubmissions.entries()) {
    if (now - timestamp > 120000) {
      recentSubmissions.delete(k);
    }
  }

  const lastSeen = recentSubmissions.get(key);
  if (lastSeen && now - lastSeen < windowMs) {
    return true;
  }
  recentSubmissions.set(key, now);
  return false;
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

export async function POST(req: NextRequest) {
  try {
    let body: Record<string, unknown> | null = null;
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      body = await req.json().catch(() => null);
    } else if (
      contentType.includes("application/x-www-form-urlencoded") ||
      contentType.includes("multipart/form-data")
    ) {
      try {
        const formData = await req.formData();
        const parsed: Record<string, unknown> = {};
        formData.forEach((val, key) => {
          parsed[key] = typeof val === "string" ? val : val.name;
        });
        body = parsed;
      } catch {
        body = null;
      }
    } else {
      // Fallback try JSON, then URLSearchParams text
      body = await req.json().catch(async () => {
        try {
          const text = await req.text();
          if (!text) return null;
          const params = new URLSearchParams(text);
          const parsed: Record<string, unknown> = {};
          params.forEach((val, key) => {
            parsed[key] = val;
          });
          return Object.keys(parsed).length > 0 ? parsed : null;
        } catch {
          return null;
        }
      });
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request payload format." },
        { status: 400 }
      );
    }

    // Spam protection: honeypot field + per-IP rate limit
    const blocked = await guardLeadSubmission("tmip-lead", req.headers, body);
    if (blocked) return blocked;

    const {
      name,
      full_name,
      fullName,
      phone,
      mobile,
      mobile_number,
      email,
      work_email,
      workEmail,
      company,
      role,
      fleet_size,
      fleetSize,
      fleet,
      vehicleType,
      vehicle_type,
      vehicle,
      tms,
      region,
      timeSlot,
      time_slot,
      slot,
      context,
      lead_source,
      campaign_type,
      form_id,
      utm_source,
      utm_medium,
      utm_campaign,
      utm_term,
      utm_content,
      gclid,
      fbclid,
      ad_group,
      landing_page,
      first_landing_page,
      referrer,
      page_path,
    } = body;

    // 1. SERVER-SIDE VALIDATION & NORMALIZATION
    // full_name (required NOT NULL in public.leads)
    const normalizedName = (
      typeof fullName === "string" ? fullName : typeof full_name === "string" ? full_name : typeof name === "string" ? name : ""
    ).trim();
    if (!normalizedName || normalizedName.length < 2) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid full name." },
        { status: 400 }
      );
    }

    // work_email (required NOT NULL in public.leads)
    const rawEmail = (
      typeof workEmail === "string" ? workEmail : typeof work_email === "string" ? work_email : typeof email === "string" ? email : ""
    ).trim().toLowerCase();
    if (!rawEmail || !isValidEmail(rawEmail)) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid work email address." },
        { status: 400 }
      );
    }
    const normalizedEmail = rawEmail;

    // mobile_number (phone may be optional on /tmip/demo, but strictly validated if provided)
    const rawPhone = (
      typeof mobile_number === "string"
        ? mobile_number
        : typeof mobile === "string"
        ? mobile
        : typeof phone === "string"
        ? phone
        : ""
    ).trim();
    let normalizedPhone = "N/A";
    let last10 = "";
    if (rawPhone) {
      const cleanDigits = rawPhone.replace(/\D/g, "");
      if (/[a-zA-Z]/.test(rawPhone) || cleanDigits.length !== 10 || !/^[6-9]\d{9}$/.test(cleanDigits)) {
        return NextResponse.json(
          { success: false, error: "Please provide a valid 10-digit mobile number." },
          { status: 400 }
        );
      }
      last10 = cleanDigits;
      normalizedPhone = `+91${cleanDigits}`;
    }

    // company (required NOT NULL in public.leads)
    const normalizedCompany = typeof company === "string" ? company.trim() : "";
    if (!normalizedCompany || normalizedCompany.length < 2) {
      return NextResponse.json(
        { success: false, error: "Please provide your company or fleet name." },
        { status: 400 }
      );
    }

    // fleet_size (nullable in public.leads)
    const rawFleet =
      typeof fleet === "string" || typeof fleet === "number"
        ? String(fleet).trim()
        : typeof fleet_size === "string" || typeof fleet_size === "number"
        ? String(fleet_size).trim()
        : typeof fleetSize === "string" || typeof fleetSize === "number"
        ? String(fleetSize).trim()
        : "";
    const parsedFleetSize = rawFleet ? parseInt(rawFleet.replace(/\D/g, ""), 10) || null : null;

    // 2. IDEMPOTENCY / RAPID DUPLICATE SUBMISSION CHECK
    const idempotencyKey = `tmip_${normalizedEmail}_${last10 || 'nophone'}`;
    if (isDuplicateSubmission(idempotencyKey)) {
      return NextResponse.json(
        { success: false, error: "A submission with these details was already received. Please wait a moment." },
        { status: 429 }
      );
    }

    const timestamp = new Date().toISOString();
    const userAgent = req.headers.get("user-agent") || undefined;

    // 3. DATABASE PERSISTENCE (Source of Truth - Exact verified public.leads schema)
    const supabase = getSupabaseClient();
    if (!supabase) {
      console.error(
        "[TMIP Lead Ingestion] Database configuration missing: SUPABASE_URL or SUPABASE_SECRET_KEY not set."
      );
      return NextResponse.json(
        {
          success: false,
          error: "Something went wrong while submitting your request. Please try again or call 1800 833 0233.",
        },
        { status: 500 }
      );
    }

    const isDemoBooking =
      form_id === "tmip_demo" ||
      lead_source === "TMIP Demo" ||
      page_path === "/tmip/demo" ||
      typeof vehicleType === "string" ||
      typeof role === "string";

    const finalFormId =
      typeof form_id === "string" && form_id.trim()
        ? form_id.trim()
        : isDemoBooking
        ? "tmip_demo"
        : "tmip_campaign_lead";

    const finalLeadSource =
      typeof lead_source === "string" && lead_source.trim()
        ? lead_source.trim()
        : isDemoBooking
        ? "TMIP Demo"
        : "website";

    const finalCampaignType =
      typeof campaign_type === "string" && campaign_type.trim()
        ? campaign_type.trim()
        : isDemoBooking
        ? "tmip_demo"
        : "tmip_campaign";

    const insertPayload = {
      full_name: normalizedName,
      mobile_number: normalizedPhone,
      work_email: normalizedEmail,
      company: normalizedCompany,
      fleet_size: parsedFleetSize,

      lead_source: finalLeadSource,
      campaign_type: finalCampaignType,
      form_id: finalFormId,
      status: "new",

      utm_source: typeof utm_source === "string" && utm_source.trim() ? utm_source.trim() : null,
      utm_medium: typeof utm_medium === "string" && utm_medium.trim() ? utm_medium.trim() : null,
      utm_campaign:
        typeof utm_campaign === "string" && utm_campaign.trim() ? utm_campaign.trim() : null,
      utm_term: typeof utm_term === "string" && utm_term.trim() ? utm_term.trim() : null,
      utm_content:
        typeof utm_content === "string" && utm_content.trim() ? utm_content.trim() : null,

      gclid: typeof gclid === "string" && gclid.trim() ? gclid.trim() : null,
      fbclid: typeof fbclid === "string" && fbclid.trim() ? fbclid.trim() : null,
      ad_group: typeof ad_group === "string" && ad_group.trim() ? ad_group.trim() : null,

      landing_page:
        typeof landing_page === "string" && landing_page.trim()
          ? landing_page.trim()
          : isDemoBooking
          ? "https://treel.in/tmip/demo"
          : "https://treel.in/lp-tmip",
      first_landing_page:
        typeof first_landing_page === "string" && first_landing_page.trim()
          ? first_landing_page.trim()
          : null,
      referrer: typeof referrer === "string" && referrer.trim() ? referrer.trim() : null,
      page_path:
        typeof page_path === "string" && page_path.trim()
          ? page_path.trim()
          : isDemoBooking
          ? "/tmip/demo"
          : "/lp-tmip",
      user_agent: userAgent || null,

      attribution_metadata: {
        role: typeof role === "string" ? role : null,
        vehicle_type: typeof vehicleType === "string" ? vehicleType : typeof vehicle_type === "string" ? vehicle_type : typeof vehicle === "string" ? vehicle : null,
        time_slot: typeof timeSlot === "string" ? timeSlot : typeof time_slot === "string" ? time_slot : typeof slot === "string" ? slot : null,
        tms: typeof tms === "string" ? tms : null,
        region: typeof region === "string" ? region : null,
        context: typeof context === "string" ? context : null,
        raw_fleet_size: rawFleet || null,
        product_line: "tmip_enterprise",
        form_id: finalFormId,
      },
      email_notification_status: "skipped",
    };

    const { data: insertData, error: insertError } = await supabase
      .from("leads")
      .insert([insertPayload])
      .select("id")
      .single();

    if (insertError) {
      console.error(
        "[TMIP Lead Ingestion Critical] Database insertion failed:",
        insertError.message,
        insertError
      );
      return NextResponse.json(
        {
          success: false,
          error: "Database insertion error. Please retry or call toll-free 1800 833 0233.",
        },
        { status: 500 }
      );
    }

    const insertedLeadId = insertData?.id || `TL-${Date.now()}`;

    // 4. AMAZON SES NOTIFICATION (Only after successful persistence)
    if (isSesConfigured()) {
      try {
        const primaryRecipient =
          process.env.SES_LEADS_EMAIL || process.env.SES_FROM_EMAIL || "sales@treel.in";
        const secondRecipient =
          process.env.TMIP_CAMPAIGN_SECOND_EMAIL ||
          process.env.TMIP_LEADS_SECONDARY_EMAIL ||
          process.env.SES_LEADS_SECONDARY_EMAIL;

        const recipients = [primaryRecipient];
        const ccAddresses: string[] = [];
        if (secondRecipient && secondRecipient.trim() && secondRecipient.trim() !== primaryRecipient) {
          ccAddresses.push(secondRecipient.trim());
        }

        const originPath = typeof page_path === "string" && page_path.trim() ? page_path.trim() : (typeof landing_page === "string" && landing_page.includes("/lp-tmip") ? "/lp-tmip" : "/tmip/demo");

        let tag = "TMIP DEMO";
        let formDisplayName = "TMIP Enterprise Demo";

        if (originPath.includes("/lp-tmip") || finalFormId.includes("campaign") || (typeof campaign_type === "string" && campaign_type.includes("campaign"))) {
          tag = `TMIP CAMPAIGN LEAD - ${originPath}`;
          formDisplayName = `TMIP Campaign Quick Lead (${originPath})`;
        } else if (originPath.includes("/demo") || finalFormId.includes("demo_page")) {
          tag = `TMIP DEMO - /tmip/demo`;
          formDisplayName = "TMIP Enterprise Demo Booking (/tmip/demo)";
        } else if (finalFormId === "tmip_footer_demo" || originPath === "/tmip") {
          tag = `TMIP FOOTER FORM - /tmip`;
          formDisplayName = "TMIP Footer Enterprise Demo (/tmip)";
        } else if (originPath.includes("roi-calculator")) {
          tag = `TMIP ROI INQUIRY - /tmip/roi-calculator`;
          formDisplayName = "TMIP ROI Calculator Analysis (/tmip/roi-calculator)";
        } else {
          tag = `TMIP ENTERPRISE LEAD - ${originPath}`;
          formDisplayName = `TMIP Enterprise Inquiry (${originPath})`;
        }

        const fleetInfo = parsedFleetSize ? `${parsedFleetSize} Trucks` : rawFleet || "Enterprise Fleet";
        const emailSubject = `[${tag}] ${normalizedName} — ${normalizedCompany} (${fleetInfo})`;

        const emailHtml = `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(formDisplayName)}</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1e293b; background-color: #f8fafc; margin: 0; padding: 24px;">
    <div style="max-width: 620px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <div style="background: #050a17; padding: 24px; border-bottom: 3px solid #3b82f6;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
          <span style="font-family: monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; color: #38bdf8; font-weight: 700;">
            ${escapeHtml(tag)}
          </span>
          <span style="background: rgba(59, 130, 246, 0.2); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.4); font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 3px; font-family: monospace;">
            FLEET DEMO
          </span>
        </div>
        <h2 style="margin: 0; font-size: 20px; color: #ffffff; letter-spacing: -0.02em;">Treel Mobility — New TMIP Fleet Lead</h2>
        <p style="margin: 6px 0 0 0; font-size: 13px; color: #94a3b8; font-family: monospace;">Originating Page: <strong style="color: #ffffff;">${escapeHtml(originPath)}</strong> · Form: ${escapeHtml(formDisplayName)}</p>
      </div>
      
      <div style="padding: 24px;">
        <h3 style="margin: 0 0 16px 0; font-size: 16px; color: #0f172a; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px;">Contact &amp; Fleet Details</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 24px;">
          <tr>
            <td style="padding: 8px 0; width: 140px; color: #64748b; font-weight: 500;">Lead Name:</td>
            <td style="padding: 8px 0; color: #0f172a; font-weight: 600;">${escapeHtml(normalizedName)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Mobile:</td>
            <td style="padding: 8px 0; color: #2563eb; font-weight: 600;"><a href="tel:${escapeHtml(normalizedPhone)}" style="color: #2563eb; text-decoration: none;">${escapeHtml(normalizedPhone)}</a></td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Work Email:</td>
            <td style="padding: 8px 0; color: #0f172a;"><a href="mailto:${escapeHtml(normalizedEmail)}" style="color: #0f172a; text-decoration: none;">${escapeHtml(normalizedEmail)}</a></td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Company:</td>
            <td style="padding: 8px 0; color: #0f172a; font-weight: 600;">${escapeHtml(normalizedCompany)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Fleet Scale:</td>
            <td style="padding: 8px 0; color: #059669; font-weight: 700;">${parsedFleetSize ? `${escapeHtml(parsedFleetSize)} Vehicles` : escapeHtml(rawFleet || "Not specified")}</td>
          </tr>
          <tr>
            <td style="padding: 8px 0; color: #64748b; font-weight: 500;">Lead Record ID:</td>
            <td style="padding: 8px 0; color: #64748b; font-family: monospace;">${escapeHtml(insertedLeadId)}</td>
          </tr>
        </table>

        <h3 style="margin: 0 0 16px 0; font-size: 16px; color: #0f172a; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px;">Marketing &amp; Attribution</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; font-family: monospace; background: #f8fafc; border-radius: 6px; padding: 12px;">
          <tr>
            <td style="padding: 6px 12px; color: #64748b; width: 140px;">Form ID:</td>
            <td style="padding: 6px 12px; color: #0f172a; font-weight: 600;">${escapeHtml(finalFormId)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">Ad Group:</td>
            <td style="padding: 6px 12px; color: #0f172a; font-weight: 600;">${escapeHtml(ad_group || "default")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">UTM Source:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(utm_source || "direct / organic")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">UTM Medium:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(utm_medium || "none")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">UTM Campaign:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(utm_campaign || "none")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">UTM Term:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(utm_term || "none")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">UTM Content:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(utm_content || "none")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">Google GCLID:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(gclid || "none")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">Meta FBCLID:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(fbclid || "none")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">Landing URL:</td>
            <td style="padding: 6px 12px; color: #0f172a; word-break: break-all;">${escapeHtml(landing_page || "https://treel.in/lp-tmip")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">First Page:</td>
            <td style="padding: 6px 12px; color: #0f172a; word-break: break-all;">${escapeHtml(first_landing_page || "direct")}</td>
          </tr>
          <tr>
            <td style="padding: 6px 12px; color: #64748b;">Referrer:</td>
            <td style="padding: 6px 12px; color: #0f172a;">${escapeHtml(referrer || "none")}</td>
          </tr>
        </table>

        <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8; text-align: center;">
          Received on ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST · Treel Mobility Solutions Pvt. Ltd.
        </div>
      </div>
    </div>
  </body>
</html>
        `;

        await sendEmail({
          to: recipients,
          cc: ccAddresses.length > 0 ? ccAddresses : undefined,
          subject: emailSubject,
          html: emailHtml,
          replyTo: normalizedEmail,
        });

        // Dispatch confirmation email from hello@treel.in to the recipient
        if (normalizedEmail) {
          try {
            await sendTmipLeadConfirmationEmail({
              name: normalizedName,
              email: normalizedEmail,
              company: normalizedCompany,
              phone: normalizedPhone,
              fleetSize: parsedFleetSize ?? undefined,
              sourcePage: typeof landing_page === "string" ? landing_page : "/lp-tmip",
              interest: typeof context === "string" ? context : undefined,
            });
          } catch (userMailErr) {
            console.warn("[TMIP Lead] Customer confirmation email dispatch warning:", userMailErr);
          }
        }

        // Update email_notification_status to sent
        if (insertedLeadId && typeof insertedLeadId === "string" && !insertedLeadId.startsWith("TL-")) {
          await supabase
            .from("leads")
            .update({ email_notification_status: "sent" })
            .eq("id", insertedLeadId);
        }
      } catch (emailErr: any) {
        console.error("[TMIP Lead Ingestion] Amazon SES notification failed:", emailErr);
        if (insertedLeadId && typeof insertedLeadId === "string" && !insertedLeadId.startsWith("TL-")) {
          await supabase
            .from("leads")
            .update({
              email_notification_status: "failed",
              email_notification_error: emailErr?.message || "SES send failure",
            })
            .eq("id", insertedLeadId);
        }
      }
    }

    // 5. SUCCESS RESPONSE (Database persisted)
    return NextResponse.json(
      {
        success: true,
        leadId: insertedLeadId,
        timestamp,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal Server Error";
    console.error("[TMIP Lead Ingestion Critical] Unexpected server exception:", message);
    return NextResponse.json(
      {
        success: false,
        error: "Something went wrong while submitting your request. Please try again or call 1800 833 0233.",
      },
      { status: 500 }
    );
  }
}
