import { checkServiceability, isShiprocketConfigured } from '@/lib/integrations';

export type DeliveryCheck =
  | { ok: true; checked: boolean }
  | { ok: false; message: string };

/**
 * Confirms with Shiprocket that a courier delivers to this pincode (and accepts COD when needed)
 * before an order is taken.
 *
 * Fails open: if Shiprocket isn't configured or is unreachable, the order is allowed
 * (checked: false) so a Shiprocket outage never blocks sales. Only a definite
 * "no courier serves this pincode" answer blocks the order.
 */
export async function checkDeliveryPincode(params: {
  pincode: string;
  weightKg: number;
  cod: boolean;
}): Promise<DeliveryCheck> {
  if (!isShiprocketConfigured()) return { ok: true, checked: false };

  const pickup = (process.env.SHIPROCKET_PICKUP_POSTCODE || '').trim();
  if (!/^[1-9]\d{5}$/.test(pickup)) {
    console.warn('[Delivery Check] SHIPROCKET_PICKUP_POSTCODE is not set; skipping pincode check.');
    return { ok: true, checked: false };
  }

  try {
    const res = await checkServiceability({
      pickup_postcode: pickup,
      delivery_postcode: params.pincode,
      weight: Math.max(0.1, params.weightKg),
      cod: params.cod ? 1 : 0,
    });

    if (res.success) {
      const couriers = res.data?.data?.available_courier_companies ?? [];
      if (couriers.length > 0) return { ok: true, checked: true };
      return { ok: false, message: notServiceableMessage(params.cod) };
    }

    // Shiprocket answers "not serviceable" as an error response (HTTP 404 / status 404).
    const details = res.error?.details as { status?: number; status_code?: number } | undefined;
    const msg = String(res.error?.message || '');
    if (details?.status === 404 || details?.status_code === 404 || /not serviceable|no courier/i.test(msg)) {
      return { ok: false, message: notServiceableMessage(params.cod) };
    }

    console.error('[Delivery Check] Shiprocket check failed; allowing order.', res.error?.code, msg);
    return { ok: true, checked: false };
  } catch (err) {
    console.error('[Delivery Check] Unexpected error; allowing order.', err);
    return { ok: true, checked: false };
  }
}

function notServiceableMessage(cod: boolean): string {
  return cod
    ? 'Cash on Delivery is not available for this PIN code. Please choose online payment, or call 1800 833 0233.'
    : 'We are unable to deliver to this PIN code right now. Please check the PIN code, or call 1800 833 0233.';
}
