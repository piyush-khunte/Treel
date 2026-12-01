/**
 * Shared shipping rules used by checkout (client + server) and the Shiprocket sync.
 * Safe to import from client components: no server-only dependencies here.
 */

/** All 28 states and 8 union territories, spelled as Shiprocket expects. */
export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

/** Older spellings that may still arrive from saved forms. */
const STATE_ALIASES: Record<string, string> = {
  "delhi ncr": "Delhi",
  "new delhi": "Delhi",
  "jammu & kashmir": "Jammu and Kashmir",
  "orissa": "Odisha",
  "pondicherry": "Puducherry",
};

/** Returns the canonical state name, or null if it isn't a valid Indian state/UT. */
export function normalizeIndianState(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!v) return null;
  const lower = v.toLowerCase();
  if (STATE_ALIASES[lower]) return STATE_ALIASES[lower];
  return INDIAN_STATES.find((s) => s.toLowerCase() === lower) ?? null;
}

/**
 * Normalises an Indian mobile number to the 10 digits Shiprocket expects.
 * Accepts "+91 98765 43210", "09876543210", "919876543210", "98765-43210".
 * Returns null if it isn't a valid Indian mobile number.
 */
export function normalizeIndianPhone(value: unknown): string | null {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/**
 * Packed parcel estimates per product, used for Shiprocket weight/box.
 * ESTIMATES — confirm with the warehouse and adjust; couriers bill on the higher of
 * actual and volumetric weight (L×B×H / 5000), so under-declaring causes extra charges.
 */
export const PARCEL_SPECS = {
  /** Suraksha kit: in-cab display, mount, wiring harness and box (without sensors). */
  surakshaBaseKg: 1.0,
  /** Each Suraksha tyre sensor with anti-theft lock. */
  surakshaPerSensorKg: 0.08,
  surakshaBox: { length: 30, breadth: 22, height: 12 },
  /** Personal TPMS kit (car or bike sensors, optional small display). */
  personalKitKg: 0.5,
  personalBox: { length: 18, breadth: 14, height: 6 },
} as const;

export interface ParcelItem {
  sku?: string;
  variant_id?: string;
  quantity?: number;
}

export interface ParcelEstimate {
  weight: number; // kg
  length: number; // cm
  breadth: number; // cm
  height: number; // cm
}

function surakshaTyres(item: ParcelItem): number | null {
  const sku = String(item.sku || "").toUpperCase();
  const variant = String(item.variant_id || "").toLowerCase();
  const m = sku.match(/^SKU-SURAKSHA-(\d+)W$/) || variant.match(/^suraksha_(\d+)w$/);
  return m ? Number(m[1]) : null;
}

/**
 * Estimates total weight and a combined box for all items in the order.
 * Multiple units are stacked: the height grows with the number of boxes.
 */
export function estimateParcel(items: ParcelItem[]): ParcelEstimate {
  let weight = 0;
  let length = 0;
  let breadth = 0;
  let height = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const tyres = surakshaTyres(item);
    const box = tyres !== null ? PARCEL_SPECS.surakshaBox : PARCEL_SPECS.personalBox;
    const unitKg =
      tyres !== null
        ? PARCEL_SPECS.surakshaBaseKg + tyres * PARCEL_SPECS.surakshaPerSensorKg
        : PARCEL_SPECS.personalKitKg;

    weight += unitKg * qty;
    length = Math.max(length, box.length);
    breadth = Math.max(breadth, box.breadth);
    height += box.height * qty;
  }

  if (weight === 0) {
    const b = PARCEL_SPECS.personalBox;
    return { weight: PARCEL_SPECS.personalKitKg, ...b };
  }

  return {
    weight: Math.round(weight * 100) / 100,
    length,
    breadth,
    height: Math.min(height, 120),
  };
}
