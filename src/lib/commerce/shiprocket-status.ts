/**
 * Maps a Shiprocket shipment status to this site's order status.
 *
 * Order matters: return / failure statuses are checked first, because several of them
 * contain words like "DELIVERED" or "IN TRANSIT" (e.g. "UNDELIVERED", "RTO DELIVERED",
 * "RTO IN TRANSIT"). Returns null for statuses that shouldn't change the order.
 */
export function mapShiprocketStatus(raw: string): string | null {
  const s = (raw || '').toUpperCase().trim();
  if (!s) return null;

  if (s.includes('RTO') || s.includes('RETURN')) return 'return_initiated';
  if (s.includes('CANCEL')) return 'cancelled';
  if (s.includes('LOST') || s.includes('DAMAGED') || s.includes('DESTROYED')) return 'exception';
  if (s.includes('UNDELIVERED') || s.includes('NOT DELIVERED') || s.includes('DELIVERY DELAYED') || s.includes('NDR'))
    return 'delivery_attempted';
  if (s.includes('OUT FOR DELIVERY')) return 'out_for_delivery';
  if (s === 'DELIVERED' || s.includes('DELIVERED')) return 'delivered';
  if (
    s.includes('IN TRANSIT') ||
    s.includes('SHIPPED') ||
    s.includes('PICKED UP') ||
    s.includes('DISPATCHED') ||
    s.includes('REACHED') ||
    s.includes('HUB')
  )
    return 'dispatched';
  if (
    s.includes('AWB ASSIGNED') ||
    s.includes('LABEL GENERATED') ||
    s.includes('READY TO SHIP') ||
    s.includes('PICKUP SCHEDULED') ||
    s.includes('PICKUP QUEUED') ||
    s.includes('OUT FOR PICKUP') ||
    s.includes('MANIFEST')
  )
    return 'preparing';
  return null;
}
