import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSupabaseAdminClient } from '@/lib/commerce/order-storage';
import { isSesConfigured, sendShippingNotificationEmail } from '@/lib/integrations';
import { getShipment, getShipmentByAwb, saveShipment } from '@/lib/commerce/shipment-store';
import { mapShiprocketStatus } from '@/lib/commerce/shiprocket-status';

function tokensEqual(provided: string, expected: string): boolean {
  // Hash both so the comparison is constant-time regardless of length.
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/** Only trust tracking links that point at Shiprocket; anything else would end up in customer emails. */
function safeTrackingUrl(value: unknown, awbCode: unknown): string | undefined {
  if (typeof value === 'string') {
    try {
      const u = new URL(value);
      const host = u.hostname.toLowerCase();
      const isShiprocket = ['shiprocket.co', 'shiprocket.in'].some((d) => host === d || host.endsWith(`.${d}`));
      if (u.protocol === 'https:' && isShiprocket) return u.toString();
    } catch {
      // fall through
    }
  }
  if (typeof awbCode === 'string' || typeof awbCode === 'number') {
    return `https://shiprocket.co/tracking/${encodeURIComponent(String(awbCode))}`;
  }
  return undefined;
}

export async function POST(req: NextRequest) {
  try {
    // Shared-secret verification is mandatory: fail closed when it isn't configured.
    // Configure the same value as the "Token" in Shiprocket → Settings → API → Webhooks
    // (Shiprocket sends it in the x-api-key header).
    const expectedToken = process.env.SHIPROCKET_WEBHOOK_TOKEN || process.env.SHIPROCKET_WEBHOOK_SECRET;
    if (!expectedToken) {
      console.error('[Shiprocket Status Update] SHIPROCKET_WEBHOOK_TOKEN is not configured; rejecting webhook.');
      return NextResponse.json(
        { success: false, error: 'Webhook not configured' },
        { status: 503 }
      );
    }

    const authHeader = req.headers.get('authorization');
    const providedToken =
      req.headers.get('x-api-key') ||
      (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null);

    if (!providedToken || !tokensEqual(providedToken, expectedToken)) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized status update request' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON payload' },
        { status: 400 }
      );
    }

    // Extract Shiprocket shipment/order update attributes
    const channelOrderId =
      body.channel_order_id ||
      body.order_id ||
      body.custom_order_id ||
      body.order_ref;
    const awbCode = body.awb || body.awb_code || body.airway_bill_no;
    const courierName = body.courier_name || body.courier || 'Shiprocket Logistics';
    const rawStatus = (
      body.current_status ||
      body.status ||
      body.shipment_status ||
      body.order_status ||
      ''
    ).toUpperCase();
    const trackingUrl = safeTrackingUrl(body.tracking_url, awbCode);

    const mappedStatus = mapShiprocketStatus(rawStatus);

    if (!channelOrderId && !awbCode) {
      return NextResponse.json(
        { success: false, error: 'Missing order_id or awb identifier' },
        { status: 400 }
      );
    }

    // Only orders created by this site have a shipment record. Updates for any other order
    // (e.g. orders from another storefront on the same Shiprocket account) are acknowledged and ignored.
    const shipment =
      (channelOrderId ? await getShipment(String(channelOrderId)) : null) ||
      (awbCode ? await getShipmentByAwb(String(awbCode)) : null);

    if (!shipment) {
      return NextResponse.json({ success: true, message: 'Order not managed by this site; ignored.', mappedStatus });
    }

    const orderId = shipment.orderId;
    const supabase = getSupabaseAdminClient();

    // Unknown statuses keep the order's current status rather than resetting it.
    if (mappedStatus) {
      const { error: statusErr } = await supabase
        .from('TreelEcommerce.checkouts')
        .update({ status: mappedStatus })
        .eq('_id', orderId);
      if (statusErr) console.error('[Shiprocket Status Update] Order status update failed', orderId, statusErr.message);
    }

    const notified = new Set(shipment.notifiedStatuses || []);
    const shouldEmail =
      (mappedStatus === 'dispatched' || mappedStatus === 'out_for_delivery') && !notified.has(mappedStatus);

    let emailed = false;
    if (shouldEmail && isSesConfigured()) {
      const { data: rows } = await supabase
        .from('TreelEcommerce.checkouts')
        .select('contact, firstname, lastname')
        .eq('_id', orderId)
        .limit(1);
      const order = rows?.[0];
      if (order?.contact) {
        try {
          const customerName = `${order.firstname || ''} ${order.lastname || ''}`.trim() || 'Valued Customer';
          await sendShippingNotificationEmail({
            customerName,
            customerEmail: order.contact,
            orderId,
            courierName: courierName || shipment.courierName || 'Shiprocket Partner Carrier',
            awbCode: awbCode || shipment.awbCode || 'N/A',
            trackingUrl: trackingUrl || shipment.trackingUrl,
          });
          emailed = true;
        } catch (emailErr) {
          console.error('[Shiprocket Status Update] Shipping notification email error:', emailErr);
        }
      }
    }
    if (emailed && mappedStatus) notified.add(mappedStatus);

    await saveShipment(orderId, {
      awbCode: awbCode ? String(awbCode) : shipment.awbCode,
      courierName: body.courier_name || body.courier || shipment.courierName,
      trackingUrl: trackingUrl || shipment.trackingUrl,
      shippingStatus: mappedStatus || shipment.shippingStatus,
      rawStatus: rawStatus || shipment.rawStatus,
      notifiedStatuses: [...notified],
    });

    return NextResponse.json({
      success: true,
      message: 'Shiprocket status update processed successfully',
      mappedStatus,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown status update error';
    console.error('[Shiprocket Status Update Exception]', message);
    return NextResponse.json(
      { success: false, error: 'Failed to process status update' },
      { status: 500 }
    );
  }
}
