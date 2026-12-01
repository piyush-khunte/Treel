import {
  isShiprocketConfigured,
  createShiprocketOrder,
  CreateShiprocketOrderPayload,
  isSesConfigured,
  sendEmail,
} from '@/lib/integrations';
import { escapeHtml } from '@/lib/security/escape-html';
import { CheckoutPayload } from './order-storage';
import { estimateParcel, normalizeIndianPhone, normalizeIndianState } from './shipping-rules';
import { saveShipment } from './shipment-store';

export interface ShiprocketSyncResult {
  success: boolean;
  configured: boolean;
  shiprocketOrderId?: number;
  shipmentId?: number;
  awbCode?: string;
  courierName?: string;
  error?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Builds Shiprocket line items whose total equals what the customer actually pays.
 * A coupon discount is spread across the lines in proportion to their value, so for COD
 * the courier collects the discounted amount, never the full catalogue price.
 */
export function buildShiprocketItems(checkout: CheckoutPayload) {
  const lines = (checkout.items || []).map((it, idx) => ({
    name: it.name || it.title || 'Treel TPMS Smart Sensor Kit',
    sku: it.sku || it.variant_id || `TRL-ITEM-${idx + 1}`,
    units: Math.max(1, Number(it.quantity) || 1),
    unitPrice: Number(it.price_inr ?? it.price) || 0,
  }));

  const payable = round2(Number(checkout.totalInr) || 0);
  if (lines.length === 0) {
    return {
      items: [{ name: 'Treel Smart Sensor Kit', sku: 'TRL-TPMS-KIT', units: 1, selling_price: payable, discount: 0, tax: 0 }],
      subTotal: payable,
    };
  }

  const gross = lines.reduce((s, l) => s + l.unitPrice * l.units, 0);
  const discount = Math.max(0, round2(gross - payable));
  let remaining = discount;

  const items = lines.map((l, i) => {
    const lineGross = l.unitPrice * l.units;
    const share = i === lines.length - 1 ? remaining : round2(gross > 0 ? (discount * lineGross) / gross : 0);
    remaining = round2(remaining - share);
    return {
      name: l.name,
      sku: l.sku,
      units: l.units,
      selling_price: round2((lineGross - share) / l.units),
      discount: 0,
      tax: 0,
    };
  });

  // Report the exact sum Shiprocket will see (may differ from payable by < ₹0.01 per unit due to rounding).
  const subTotal = round2(items.reduce((s, it) => s + it.selling_price * it.units, 0));
  return { items, subTotal };
}

/**
 * Creates the shipment order in Shiprocket for an order already saved in the database.
 * Every outcome is recorded in the shipment store; failures also email the operations team
 * so the order can be created by hand in Shiprocket. Never throws.
 */
export async function syncOrderToShiprocket(params: {
  orderId: string;
  checkout: CheckoutPayload;
  paymentMethod: 'online' | 'cod';
}): Promise<ShiprocketSyncResult> {
  const { orderId, checkout, paymentMethod } = params;

  const fail = async (error: string, configured = true): Promise<ShiprocketSyncResult> => {
    console.error(`[Shiprocket Order Sync] Order ${orderId} not sent: ${error}`);
    await saveShipment(orderId, { paymentMethod, syncState: 'sync_failed', syncError: error });
    await alertOpsTeam(orderId, paymentMethod, checkout, error);
    return { success: false, configured, error };
  };

  if (!isShiprocketConfigured()) {
    return fail('Shiprocket is not configured in the server environment.', false);
  }

  // Shiprocket rejects phones that aren't 10 digits, and a wrong state misroutes the parcel.
  const phone = normalizeIndianPhone(checkout.phone);
  const state = normalizeIndianState(checkout.state);
  if (!phone) return fail(`invalid phone number "${checkout.phone}"`);
  if (!state) return fail(`invalid state "${checkout.state}"`);

  const parcel = estimateParcel(checkout.items || []);
  const { items, subTotal } = buildShiprocketItems(checkout);

  const nameParts = (checkout.fullName || 'Valued Customer').trim().split(/\s+/);
  const firstName = nameParts[0] || 'Valued';
  const lastName = nameParts.slice(1).join(' ') || 'Customer';

  // Order date in IST (servers run in UTC).
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const p2 = (n: number) => String(n).padStart(2, '0');
  const orderDate = `${ist.getUTCFullYear()}-${p2(ist.getUTCMonth() + 1)}-${p2(ist.getUTCDate())} ${p2(ist.getUTCHours())}:${p2(ist.getUTCMinutes())}`;

  const payload: CreateShiprocketOrderPayload = {
    order_id: orderId,
    order_date: orderDate,
    pickup_location: process.env.SHIPROCKET_PICKUP_LOCATION || 'Primary',
    billing_customer_name: firstName,
    billing_last_name: lastName,
    billing_address: checkout.address,
    billing_address_2: checkout.addressoptional || '',
    billing_city: checkout.city,
    billing_pincode: String(checkout.pincode).trim(),
    billing_state: state,
    billing_country: 'India',
    billing_email: checkout.email || 'customer@treel.in',
    billing_phone: phone,
    shipping_is_billing: true,
    order_items: items,
    payment_method: paymentMethod === 'cod' ? 'COD' : 'Prepaid',
    sub_total: subTotal,
    length: parcel.length,
    breadth: parcel.breadth,
    height: parcel.height,
    weight: parcel.weight,
  };

  try {
    const res = await createShiprocketOrder(payload);
    const data = res.data;

    // Shiprocket can answer HTTP 200 without creating an order; only an order_id means success.
    if (!res.success || !data || !data.order_id) {
      const detail = res.error?.message || (data as { message?: string } | undefined)?.message || 'no order ID returned';
      return fail(`Shiprocket did not create the order: ${detail}`);
    }

    await saveShipment(orderId, {
      paymentMethod,
      syncState: 'synced',
      syncError: undefined,
      shiprocketOrderId: data.order_id,
      shipmentId: data.shipment_id,
      awbCode: data.awb_code || undefined,
      courierName: data.courier_name || undefined,
    });

    return {
      success: true,
      configured: true,
      shiprocketOrderId: data.order_id,
      shipmentId: data.shipment_id,
      awbCode: data.awb_code,
      courierName: data.courier_name,
    };
  } catch (err: unknown) {
    return fail(err instanceof Error ? err.message : 'Network error communicating with Shiprocket.');
  }
}

/** Emails operations so a failed order is created manually in Shiprocket. */
async function alertOpsTeam(orderId: string, paymentMethod: string, checkout: CheckoutPayload, reason: string) {
  const to = process.env.SES_TO_EMAIL || process.env.SES_LEADS_EMAIL;
  if (!isSesConfigured() || !to) {
    console.error('[Shiprocket Order Sync] No alert email configured (SES_TO_EMAIL / SES_LEADS_EMAIL).');
    return;
  }
  const items = (checkout.items || [])
    .map((it) => `<li>${escapeHtml(String(it.name || it.title || it.sku || 'Item'))} × ${Number(it.quantity) || 1}</li>`)
    .join('');
  try {
    await sendEmail({
      to,
      subject: `[ACTION REQUIRED] Order ${orderId} was not sent to Shiprocket`,
      html: `<p>Order <strong>${escapeHtml(orderId)}</strong> is saved, but it could not be created in Shiprocket. Please create the shipment manually in the Shiprocket dashboard.</p>
<p><strong>Reason:</strong> ${escapeHtml(reason)}</p>
<ul>
<li>Payment: ${escapeHtml(paymentMethod === 'cod' ? 'Cash on Delivery' : 'Prepaid (online)')} · Amount ₹${escapeHtml(String(checkout.totalInr))}</li>
<li>Customer: ${escapeHtml(String(checkout.fullName || ''))} · ${escapeHtml(String(checkout.phone || ''))} · ${escapeHtml(String(checkout.email || ''))}</li>
<li>Address: ${escapeHtml(`${checkout.address || ''}, ${checkout.addressoptional || ''}, ${checkout.city || ''}, ${checkout.state || ''} ${checkout.pincode || ''}`)}</li>
</ul>
<p><strong>Items</strong></p><ul>${items}</ul>`,
    });
  } catch (err) {
    console.error('[Shiprocket Order Sync] Failed to send ops alert email', err);
  }
}
