import { NextRequest, NextResponse } from 'next/server';
import { isShiprocketConfigured, trackShipment } from '@/lib/integrations';
import { getSupabaseAdminClient } from '@/lib/commerce/order-storage';
import { getShipment, getShipmentByAwb, shipmentToOrderFields } from '@/lib/commerce/shipment-store';
import { mapShiprocketStatus } from '@/lib/commerce/shiprocket-status';
import { consumeLeadRateLimit, getRequestIp } from '@/lib/security/lead-guard';

/** Whitelisted, customer-safe view of a Shiprocket tracking payload. */
type SanitizedTracking = {
  currentStatus: string | null;
  currentStatusDate: string | null;
  courierName: string | null;
  expectedDeliveryDate: string | null;
  events: Array<{ date: string; activity: string; location: string }>;
};

function cleanText(value: unknown, max = 160): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Keeps only the city part of a courier scan location (e.g. "Pune_Hub (Maharashtra)" -> "Pune"). */
function cityOnly(value: unknown): string {
  const raw = cleanText(value, 120);
  if (!raw) return '';
  const first = raw.split(/[,(]/)[0].replace(/[_-](hub|dc|gateway|facility|branch|ph|sc).*$/i, '');
  return first.replace(/_/g, ' ').trim().slice(0, 60);
}

/**
 * Shiprocket returns `{ tracking_data: {...} }` for AWB lookups and an array of
 * `{ [orderId]: { tracking_data } }` for order lookups; find the tracking object in either.
 */
function findTrackingData(payload: any, depth = 0): any {
  if (!payload || typeof payload !== 'object' || depth > 3) return null;
  if (payload.tracking_data && typeof payload.tracking_data === 'object') return payload.tracking_data;
  if (Array.isArray(payload.shipment_track) || Array.isArray(payload.shipment_track_activities)) return payload;
  for (const value of Array.isArray(payload) ? payload : Object.values(payload)) {
    const found = findTrackingData(value, depth + 1);
    if (found) return found;
  }
  return null;
}

function sanitizeTracking(payload: any): SanitizedTracking | null {
  const td = findTrackingData(payload);
  if (!td) return null;
  const track = Array.isArray(td.shipment_track) && td.shipment_track.length > 0 ? td.shipment_track[0] : null;
  const scans: unknown[] = Array.isArray(td.shipment_track_activities)
    ? td.shipment_track_activities
    : Array.isArray(track?.scans)
      ? track.scans
      : [];

  const events = scans
    .slice(0, 50)
    .map((scan: any) => ({
      date: cleanText(scan?.date, 40),
      activity: cleanText(scan?.activity ?? scan?.status, 160),
      location: cityOnly(scan?.location),
    }))
    .filter((e) => e.date || e.activity);

  const currentStatus = cleanText(track?.current_status ?? td.current_status, 80) || null;
  const currentStatusDate =
    cleanText(track?.delivered_date, 40) || (events.length > 0 ? events[0].date : '') || null;

  return {
    currentStatus,
    currentStatusDate,
    courierName: cleanText(track?.courier_name, 80) || null,
    expectedDeliveryDate: cleanText(td.etd ?? track?.edd, 40) || null,
    events,
  };
}

function strParam(value: string | null): string {
  return (value || '').trim();
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const awbCode = strParam(searchParams.get('awb') || searchParams.get('awbCode')) || undefined;
  const orderId = strParam(searchParams.get('orderId') || searchParams.get('order_id')) || undefined;
  const email = strParam(searchParams.get('email') || searchParams.get('contact')).toLowerCase() || undefined;

  if (!orderId && !awbCode) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please provide your order number and the email address used for the order.',
        },
      },
      { status: 400 }
    );
  }

  // Every lookup (order ID or AWB) exposes order details, so it always needs the email
  // used at checkout, matched exactly against the order.
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please provide the email address used for this order.',
        },
      },
      { status: 400 }
    );
  }

  if ((orderId && orderId.length > 64) || (awbCode && awbCode.length > 64)) {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Please check your order number and try again.' },
      },
      { status: 400 }
    );
  }

  // Slow down order-ID / AWB / email guessing: applies to every lookup.
  const wait = await consumeLeadRateLimit('track-order', getRequestIp(req.headers));
  if (wait > 0) {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'RATE_LIMITED', message: `Too many lookups. Please try again in ${Math.ceil(wait / 60)} minute(s).` },
      },
      { status: 429, headers: { 'Retry-After': String(wait) } }
    );
  }

  // 1. Resolve the order (by ID, or by AWB via the shipment store), then confirm the email matches
  let dbOrder: any = null;
  try {
    let lookupOrderId = orderId;
    if (!lookupOrderId && awbCode) {
      const shipment = await getShipmentByAwb(awbCode);
      lookupOrderId = shipment?.orderId;
    }
    if (lookupOrderId) {
      const supabase = getSupabaseAdminClient();
      const { data, error } = await supabase
        .from('TreelEcommerce.checkouts')
        .select('*')
        .eq('_id', lookupOrderId)
        .limit(1);
      if (error) console.error('[Track Route] DB query error:', error);
      const candidate = data && data.length > 0 ? data[0] : null;
      if (candidate && typeof candidate.contact === 'string' && candidate.contact.trim().toLowerCase() === email) {
        dbOrder = candidate;
      }
    }
  } catch (dbErr) {
    console.error('[Track Route] DB query error:', dbErr);
  }

  // Shipping details for this site's orders live in the shipment store (see shipment-store.ts).
  if (dbOrder) {
    dbOrder = { ...dbOrder, ...shipmentToOrderFields(await getShipment(dbOrder._id)) };
  }

  // Without a verified order (ID/AWB + matching email) nothing is looked up or returned.
  if (!dbOrder) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'ORDER_NOT_FOUND',
          message: "We couldn't find an order matching that order number and email. Please check your confirmation email.",
        },
      },
      { status: 404 }
    );
  }

  // Only identifiers from the verified order are used for carrier lookups.
  const effectiveAwb: string | undefined = dbOrder.awb_code ? String(dbOrder.awb_code) : undefined;
  const effectiveOrderId: string | undefined = dbOrder._id ? String(dbOrder._id) : undefined;

  // 2. If Shiprocket is configured and we have AWB or a verified order ID, attempt carrier tracking
  let tracking: SanitizedTracking | null = null;
  if (isShiprocketConfigured() && (effectiveAwb || effectiveOrderId)) {
    try {
      const res = await trackShipment({ awbCode: effectiveAwb, orderId: effectiveOrderId });
      if (res.success && res.data) {
        tracking = sanitizeTracking(res.data);
      }
    } catch (trackErr) {
      console.error('[Track Route] Shiprocket tracking error:', trackErr);
    }
  }

  // 3. Synthesize the response for the verified order
  // Live Shiprocket status (same mapping as the webhook) takes priority over the stored order status.
  const liveStatus = tracking?.currentStatus ? mapShiprocketStatus(tracking.currentStatus) : null;
  const canonical = String(liveStatus || dbOrder?.status || 'processing').toLowerCase();

  const STATUS_LABELS: Record<string, string> = {
    placed: 'Order Placed',
    preparing: 'Preparing to Ship',
    dispatched: 'Dispatched & In Transit',
    out_for_delivery: 'Out for Delivery',
    delivery_attempted: 'Delivery Attempted',
    delivered: 'Delivered',
    return_initiated: 'Return Initiated',
    cancelled: 'Order Cancelled',
    exception: 'Shipment Issue: Contact Support',
  };
  let status: string;
  if (canonical in STATUS_LABELS) status = canonical;
  else if (canonical === 'pending') status = 'placed';
  else status = 'preparing'; // 'processing' and anything unrecognised
  const statusLabel = STATUS_LABELS[status];

  const orderDate = dbOrder?.date
    ? new Date(dbOrder.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Recently Placed';

  const productName = dbOrder?.['cartData[0].title'] || 'Treel order';
  const quantity = dbOrder?.['cartData[0].quantity'] || 1;
  const totalAmount = dbOrder?.price ?? null;
  const shippingAddress = dbOrder
    ? `${dbOrder.address || ''}${dbOrder.addressoptional ? `, ${dbOrder.addressoptional}` : ''}, ${dbOrder.city || ''}, ${dbOrder.state || ''} ${dbOrder.pin || ''}`.trim()
    : 'Shipping Address on File';

  const carrier = dbOrder?.courier_name || tracking?.courierName || 'Shiprocket Express Logistics';
  // No AWB yet means the courier hasn't been assigned; don't invent one or link to a dead tracking page.
  const finalAwb = effectiveAwb ? String(effectiveAwb) : null;
  const courierUrl = dbOrder?.tracking_url || (finalAwb ? `https://shiprocket.co/tracking/${encodeURIComponent(finalAwb)}` : null);

  const shipped = ['dispatched', 'out_for_delivery', 'delivery_attempted', 'delivered', 'exception'].includes(status);
  const withCourier = ['out_for_delivery', 'delivery_attempted', 'delivered'].includes(status);

  const steps: Array<{ title: string; date: string; completed: boolean; current: boolean; cancelled?: boolean }> =
    status === 'cancelled'
      ? [
          { title: 'Order Placed', date: orderDate, completed: true, current: false },
          { title: 'Cancelled', date: 'This order was cancelled', completed: false, current: true, cancelled: true },
        ]
      : [
          { title: 'Order Placed', date: orderDate, completed: true, current: status === 'placed' },
          {
            title: 'Preparing to Ship',
            date: status === 'placed' ? 'In Progress' : orderDate,
            completed: status !== 'placed',
            current: status === 'preparing',
          },
          {
            title: 'Dispatched',
            date: shipped ? 'In Transit' : 'Pending',
            completed: shipped,
            current: status === 'dispatched' || status === 'exception',
          },
          {
            title: status === 'delivery_attempted' ? 'Delivery Attempted' : 'Out for Delivery',
            date: withCourier ? (status === 'delivery_attempted' ? 'Courier will retry' : 'Out with Courier') : 'Expected soon',
            completed: status === 'delivered' || status === 'out_for_delivery',
            current: status === 'out_for_delivery' || status === 'delivery_attempted',
          },
          {
            title: 'Delivered',
            date: status === 'delivered' ? 'Delivered' : 'Pending',
            completed: status === 'delivered',
            current: status === 'delivered',
          },
        ];

  const estimatedDelivery =
    status === 'delivered'
      ? 'Delivered'
      : status === 'cancelled' || status === 'return_initiated'
        ? 'Not applicable'
        : tracking?.expectedDeliveryDate || '3-5 Business Days';

  return NextResponse.json({
    success: true,
    configured: isShiprocketConfigured(),
    data: {
      orderId: effectiveOrderId || orderId || 'TRL-ORDER',
      orderDate,
      status,
      statusLabel,
      estimatedDelivery,
      productName,
      quantity,
      totalAmount,
      shippingAddress,
      carrier,
      awbNumber: finalAwb,
      courierUrl,
      steps,
      // Whitelisted carrier fields only (never the raw Shiprocket payload).
      tracking: tracking || undefined,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object') throw new Error('invalid body');
    const pick = (...values: unknown[]) => {
      for (const v of values) if (typeof v === 'string' && v.trim()) return v.trim();
      return '';
    };
    const orderId = pick(body.orderId, body.order_id);
    const awbCode = pick(body.awbCode, body.awb);
    const email = pick(body.email, body.contact);

    const url = new URL(req.url);
    if (orderId) url.searchParams.set('orderId', orderId);
    if (awbCode) url.searchParams.set('awb', awbCode);
    if (email) url.searchParams.set('email', email);

    const getReq = new NextRequest(url.toString(), { method: 'GET', headers: req.headers });
    return GET(getReq);
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request payload',
        },
      },
      { status: 400 }
    );
  }
}

