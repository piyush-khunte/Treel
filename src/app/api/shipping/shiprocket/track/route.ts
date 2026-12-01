import { NextRequest, NextResponse } from 'next/server';
import { isShiprocketConfigured, trackShipment } from '@/lib/integrations';
import { getSupabaseAdminClient } from '@/lib/commerce/order-storage';
import { getShipment, shipmentToOrderFields } from '@/lib/commerce/shipment-store';
import { mapShiprocketStatus } from '@/lib/commerce/shiprocket-status';
import { consumeLeadRateLimit, getRequestIp } from '@/lib/security/lead-guard';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const awbCode = searchParams.get('awb') || searchParams.get('awbCode') || undefined;
  const orderId = searchParams.get('orderId') || searchParams.get('order_id') || undefined;
  const email = (searchParams.get('email') || searchParams.get('contact') || '').trim().toLowerCase() || undefined;

  // Order lookups expose the customer's shipping address, so they always need the
  // order ID *and* the email used at checkout, matched exactly.
  if (orderId && !email) {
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

  // Slow down order-ID/email guessing.
  if (orderId) {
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
  }

  // 1. Look up the order by ID, then confirm the email matches
  let dbOrder: any = null;
  if (orderId && email) {
    try {
      const supabase = getSupabaseAdminClient();
      const { data } = await supabase
        .from('TreelEcommerce.checkouts')
        .select('*')
        .eq('_id', orderId.trim())
        .limit(1);
      const candidate = data && data.length > 0 ? data[0] : null;
      if (candidate && typeof candidate.contact === 'string' && candidate.contact.trim().toLowerCase() === email) {
        dbOrder = candidate;
      }
    } catch (dbErr) {
      console.error('[Track Route] DB query error:', dbErr);
    }
  }

  // Shipping details for this site's orders live in the shipment store (see shipment-store.ts).
  if (dbOrder) {
    dbOrder = { ...dbOrder, ...shipmentToOrderFields(await getShipment(dbOrder._id)) };
  }

  // An order ID that didn't match (or whose email didn't match) is never used for carrier lookups.
  const effectiveAwb = awbCode || dbOrder?.awb_code;
  const effectiveOrderId = dbOrder?._id;

  // 2. If Shiprocket is configured and we have AWB or a verified order ID, attempt carrier tracking
  let shiprocketData: any = null;
  if (isShiprocketConfigured() && (effectiveAwb || effectiveOrderId)) {
    try {
      const res = await trackShipment({ awbCode: effectiveAwb, orderId: effectiveOrderId });
      if (res.success && res.data) {
        shiprocketData = res.data;
      }
    } catch (trackErr) {
      console.error('[Track Route] Shiprocket tracking error:', trackErr);
    }
  }

  // 3. If we found a DB order or Shiprocket data, synthesize the response
  if (dbOrder || shiprocketData) {
    // Live Shiprocket status (same mapping as the webhook) takes priority over the stored order status.
    const liveStatus = shiprocketData?.current_status ? mapShiprocketStatus(String(shiprocketData.current_status)) : null;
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

    const carrier = dbOrder?.courier_name || shiprocketData?.courier_name || 'Shiprocket Express Logistics';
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
          : '3-5 Business Days';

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
        shiprocket: shiprocketData || undefined,
      },
    });
  }

  // If no DB record or live Shiprocket data was found:
  if (!orderId && !awbCode) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please provide an order ID or AWB code to track.',
        },
      },
      { status: 400 }
    );
  }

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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const orderId = body.orderId || body.order_id;
    const awbCode = body.awbCode || body.awb;
    const email = body.email || body.contact;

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

