import { getSupabaseAdminClient } from './order-storage';

/**
 * Shiprocket shipment details for orders placed on this site.
 *
 * Stored in the generic key/value table (TreelEcommerce.t_test, testKey "treel_shipment"),
 * one row per order, so the shared orders table (TreelEcommerce.checkouts) keeps its
 * existing structure. Only orders that have a record here were created by this site.
 */
const TABLE = 'TreelEcommerce.t_test';
const KEY = 'treel_shipment';

export type ShipmentSyncState = 'synced' | 'sync_failed';

export interface ShipmentRecord {
  orderId: string;
  paymentMethod: 'online' | 'cod';
  syncState: ShipmentSyncState;
  syncError?: string;
  shiprocketOrderId?: number;
  shipmentId?: number;
  awbCode?: string;
  courierName?: string;
  trackingUrl?: string;
  /** Last status received from the Shiprocket webhook (mapped). */
  shippingStatus?: string;
  /** Raw Shiprocket status text, for reference. */
  rawStatus?: string;
  /** Statuses we have already emailed the customer about. */
  notifiedStatuses?: string[];
  createdAt: string;
  updatedAt: string;
}

const rowId = (orderId: string) => `shp_${orderId}`;

export async function getShipment(orderId: string): Promise<ShipmentRecord | null> {
  try {
    const { data, error } = await getSupabaseAdminClient()
      .from(TABLE)
      .select('item')
      .eq('testKey', KEY)
      .eq('_id', rowId(orderId))
      .limit(1);
    if (error || !data?.length) return null;
    return JSON.parse(data[0].item) as ShipmentRecord;
  } catch (err) {
    console.error('[Shipment Store] getShipment failed', orderId, err);
    return null;
  }
}

export async function getShipmentByAwb(awbCode: string): Promise<ShipmentRecord | null> {
  const all = await listShipments();
  return all.find((s) => s.awbCode && String(s.awbCode) === String(awbCode)) ?? null;
}

export async function listShipments(): Promise<ShipmentRecord[]> {
  try {
    const { data, error } = await getSupabaseAdminClient().from(TABLE).select('item').eq('testKey', KEY);
    if (error || !data) return [];
    const out: ShipmentRecord[] = [];
    for (const row of data) {
      try {
        out.push(JSON.parse(row.item) as ShipmentRecord);
      } catch {
        // skip malformed rows
      }
    }
    return out;
  } catch (err) {
    console.error('[Shipment Store] listShipments failed', err);
    return [];
  }
}

/** Creates or merges the shipment record for an order. Returns false if it could not be saved. */
export async function saveShipment(
  orderId: string,
  patch: Partial<ShipmentRecord> & { paymentMethod?: 'online' | 'cod' }
): Promise<boolean> {
  try {
    const existing = await getShipment(orderId);
    const now = new Date().toISOString();
    const record: ShipmentRecord = {
      orderId,
      paymentMethod: patch.paymentMethod ?? existing?.paymentMethod ?? 'online',
      syncState: patch.syncState ?? existing?.syncState ?? 'synced',
      createdAt: existing?.createdAt ?? now,
      ...existing,
      ...patch,
      updatedAt: now,
    };
    const { error } = await getSupabaseAdminClient().from(TABLE).upsert({
      _id: rowId(orderId),
      testKey: KEY,
      item: JSON.stringify(record),
      qty: record.syncState,
    });
    if (error) {
      console.error('[Shipment Store] saveShipment failed', orderId, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Shipment Store] saveShipment failed', orderId, err);
    return false;
  }
}

/** Fields in the shape the admin orders page and tracking already read. */
export function shipmentToOrderFields(s: ShipmentRecord | null | undefined): Record<string, unknown> {
  if (!s) return {};
  return {
    shiprocket_order_id: s.shiprocketOrderId,
    shiprocket_shipment_id: s.shipmentId,
    awb_code: s.awbCode,
    courier_name: s.courierName,
    tracking_url: s.trackingUrl,
    shiprocket_sync_state: s.syncState,
    shiprocket_sync_error: s.syncError,
    shipping_status: s.shippingStatus,
  };
}
