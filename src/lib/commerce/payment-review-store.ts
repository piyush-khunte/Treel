import { getSupabaseAdminClient } from './order-storage';
import { escapeHtml } from '@/lib/security/escape-html';
import { isSesConfigured, sendEmail } from '@/lib/integrations';

/**
 * Captured payments that could not be turned into an order automatically (amount or cart
 * mismatch, re-pricing failure, order save failure, or a payment event with no order).
 * Money has been taken, so each one needs a manual fulfil-or-refund decision.
 *
 * Stored in the generic key/value table (TreelEcommerce.t_test, testKey "treel_payment_review"),
 * one row per Razorpay payment, so repeated reports of the same payment are idempotent.
 */
const TABLE = 'TreelEcommerce.t_test';
const KEY = 'treel_payment_review';

export type PaymentReviewSource = 'verify' | 'payment_event';

export interface PaymentReviewRecord {
  paymentId: string;
  razorpayOrderId?: string;
  /** Order reference this payment would have been recorded under. */
  orderRef?: string;
  status: 'needs_review';
  /** Machine-readable reason, e.g. AMOUNT_MISMATCH. */
  reason: string;
  detail?: string;
  source: PaymentReviewSource;
  chargedPaise?: number;
  expectedPaise?: number;
  currency?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  createdAt: string;
}

const rowId = (paymentId: string) => `prv_${paymentId}`;

export async function getPaymentReview(paymentId: string): Promise<PaymentReviewRecord | null> {
  try {
    const { data, error } = await getSupabaseAdminClient()
      .from(TABLE)
      .select('item')
      .eq('testKey', KEY)
      .eq('_id', rowId(paymentId))
      .limit(1);
    if (error) {
      console.error('[Payment Review] lookup failed', paymentId, error.message);
      return null;
    }
    if (!data?.length) return null;
    return JSON.parse(data[0].item) as PaymentReviewRecord;
  } catch (err) {
    console.error('[Payment Review] lookup failed', paymentId, err);
    return null;
  }
}

function formatPaise(paise: number | undefined): string {
  return typeof paise === 'number' ? `₹${(paise / 100).toLocaleString('en-IN')} (${paise} paise)` : 'unknown';
}

async function sendReviewAlert(record: PaymentReviewRecord, saved: boolean): Promise<void> {
  const alertTo = process.env.SES_TO_EMAIL || process.env.SES_LEADS_EMAIL;
  if (!isSesConfigured() || !alertTo) {
    console.error('[Payment Review] Ops alert email not configured; review record:', record);
    return;
  }
  const rows: Array<[string, string]> = [
    ['Reason', record.reason],
    ['Details', record.detail || ''],
    ['Payment ID', record.paymentId],
    ['Razorpay order', record.razorpayOrderId || ''],
    ['Intended order ref', record.orderRef || ''],
    ['Amount charged', formatPaise(record.chargedPaise)],
    ['Amount expected', formatPaise(record.expectedPaise)],
    ['Customer', `${record.customerName || ''} ${record.customerPhone || ''} ${record.customerEmail || ''}`.trim()],
    ['Reported by', record.source === 'verify' ? 'Checkout verification' : 'Razorpay payment event'],
    ['Review record saved', saved ? 'Yes' : 'NO — database save failed, keep this email'],
  ];
  try {
    await sendEmail({
      to: alertTo,
      subject: `[ACTION REQUIRED] Paid order needs review — payment ${record.paymentId} (${record.reason})`,
      html: `<p>A Razorpay payment was captured but no order was recorded automatically. Nothing was shipped. Please fulfil the order manually or refund the payment.</p><ul>${rows
        .filter(([, v]) => v)
        .map(([k, v]) => `<li>${escapeHtml(k)}: ${escapeHtml(v)}</li>`)
        .join('')}</ul>`,
    });
  } catch (alertErr) {
    console.error('[Payment Review] Failed to send ops alert:', alertErr);
  }
}

/**
 * Records a captured payment that needs manual review and alerts ops. Idempotent per
 * payment ID: if the payment is already flagged, nothing is written and no new alert is sent.
 */
export async function flagPaymentForReview(
  input: Omit<PaymentReviewRecord, 'status' | 'createdAt'>
): Promise<{ saved: boolean; alreadyFlagged: boolean }> {
  const record: PaymentReviewRecord = { ...input, status: 'needs_review', createdAt: new Date().toISOString() };
  console.error('[CRITICAL][Payment Review] Captured payment needs manual review', record);

  if (await getPaymentReview(input.paymentId)) {
    return { saved: true, alreadyFlagged: true };
  }

  let saved = false;
  try {
    const { error } = await getSupabaseAdminClient().from(TABLE).insert({
      _id: rowId(input.paymentId),
      testKey: KEY,
      item: JSON.stringify(record),
    });
    if (error?.code === '23505') {
      // Another request flagged the same payment concurrently; it sends the alert.
      return { saved: true, alreadyFlagged: true };
    }
    if (error) {
      console.error('[Payment Review] Failed to save review record', input.paymentId, error.message);
    } else {
      saved = true;
    }
  } catch (err) {
    console.error('[Payment Review] Failed to save review record', input.paymentId, err);
  }

  await sendReviewAlert(record, saved);
  return { saved, alreadyFlagged: false };
}
