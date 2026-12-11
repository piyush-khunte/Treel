import { NextRequest, NextResponse } from 'next/server';
import { fetchRazorpayOrder, isRazorpayEventSecretConfigured, verifyEventSignature } from '@/lib/integrations';
import { findRecordedOrderForPayment, orderRefForPayment } from '@/lib/commerce/order-storage';
import { flagPaymentForReview, getPaymentReview } from '@/lib/commerce/payment-review-store';

/** Events that mean money was captured for an order. */
const CAPTURE_EVENTS = new Set(['payment.captured', 'order.paid']);

/**
 * The customer's browser normally records the order via /verify within seconds of paying.
 * Give an in-flight verify call a moment to finish before treating the order as missing.
 */
const VERIFY_GRACE_MS = 3000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Entity = Record<string, unknown>;

function asEntity(v: unknown): Entity | null {
  return v && typeof v === 'object' ? (v as Entity) : null;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/**
 * For a captured payment, make sure an order exists. If not (browser closed before
 * verification, verification failed, etc.), persist a needs-review record and alert ops.
 * Idempotent per payment ID; never throws.
 */
async function reconcileCapturedPayment(eventName: string, event: Entity): Promise<void> {
  const payload = asEntity(event.payload);
  const payment = asEntity(asEntity(payload?.payment)?.entity);
  const order = asEntity(asEntity(payload?.order)?.entity);
  const paymentId = str(payment?.id);
  if (!paymentId) {
    console.warn(`[Razorpay Event] ${eventName} without a payment entity; nothing to reconcile`);
    return;
  }
  const razorpayOrderId = str(payment?.order_id) || str(order?.id);

  // Only orders created by this site's checkout carry a cart fingerprint; ignore payments
  // from other Razorpay channels (payment links, other apps) on the same account.
  let orderNotes = asEntity(order?.notes);
  if (!orderNotes && razorpayOrderId) {
    const gw = await fetchRazorpayOrder(razorpayOrderId);
    if (gw.success && gw.data) orderNotes = gw.data.notes;
  }
  if (!razorpayOrderId || (orderNotes && !str(orderNotes.cart_fp))) {
    console.log(`[Razorpay Event] ${eventName} for payment ${paymentId} is not a site checkout order; skipped`);
    return;
  }

  // Already recorded as an order, or already flagged: nothing to do.
  let lookup = await findRecordedOrderForPayment(paymentId);
  if (lookup.found) return;
  if (await getPaymentReview(paymentId)) return;

  if (!lookup.error) {
    await sleep(VERIFY_GRACE_MS);
    lookup = await findRecordedOrderForPayment(paymentId);
    if (lookup.found) return;
  }

  const notes = orderNotes || {};
  await flagPaymentForReview({
    paymentId,
    razorpayOrderId,
    orderRef: orderRefForPayment(paymentId),
    reason: lookup.error ? 'ORDER_LOOKUP_FAILED' : 'NO_ORDER_FOR_CAPTURED_PAYMENT',
    detail: lookup.error
      ? `Razorpay reported ${eventName}, but checking for the order failed: ${lookup.error}`
      : `Razorpay reported ${eventName}, but no order was recorded for this payment (checkout verification never completed or failed). If the order appears in admin within a few minutes, no action is needed.`,
    source: 'payment_event',
    chargedPaise: num(payment?.amount),
    expectedPaise: notes.verified_total_inr ? Math.round(Number(notes.verified_total_inr) * 100) || undefined : undefined,
    currency: str(payment?.currency),
    customerName: str(notes.customer_name),
    customerEmail: str(payment?.email) || str(notes.customer_email),
    customerPhone: str(payment?.contact) || str(notes.customer_phone),
  });
}

export async function POST(req: NextRequest) {
  if (!isRazorpayEventSecretConfigured()) {
    return NextResponse.json(
      {
        success: false,
        configured: false,
        error: {
          code: 'SERVICE_NOT_CONFIGURED',
          message: 'Razorpay payment-event handler is disabled. RAZORPAY_WEBHOOK_SECRET is not configured.',
        },
      },
      { status: 503 }
    );
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: 'VALIDATION_ERROR', message: 'Unreadable request body.' } },
      { status: 400 }
    );
  }

  const signature = req.headers.get('x-razorpay-signature');
  if (!signature) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Missing x-razorpay-signature header.',
        },
      },
      { status: 400 }
    );
  }

  const verificationResult = verifyEventSignature({ rawBody, signature });
  if (!verificationResult.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'AUTHENTICATION_FAILED',
          message: 'Invalid event signature.',
        },
      },
      { status: 400 }
    );
  }

  // Signature verified: always acknowledge with 200 so Razorpay does not retry forever.
  // Failures below are logged (and flagged for review where money is involved).
  let eventName = 'unknown';
  try {
    const event = asEntity(JSON.parse(rawBody)) || {};
    eventName = str(event.event) || 'unknown';
    const paymentId = str(asEntity(asEntity(asEntity(event.payload)?.payment)?.entity)?.id);
    console.log(`[Razorpay Event Verified] Event: ${eventName}, Entity ID: ${paymentId || 'N/A'}`);

    if (CAPTURE_EVENTS.has(eventName)) {
      await reconcileCapturedPayment(eventName, event);
    }
  } catch (error: unknown) {
    console.error(`[Razorpay Event] Failed to process ${eventName}:`, error);
  }

  return NextResponse.json({ received: true, event: eventName }, { status: 200 });
}
