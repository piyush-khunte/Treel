import fs from "fs";
import { isLocalStoreWritable, writeLocalStoreFile } from "@/lib/data/local-store-fs";
import path from "path";
import { WarrantyRecord, WarrantyStatus } from "@/types/content";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "crypto";

function isSupabaseConfigured(): boolean {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^['"]|['"]$/g, "");
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return !!url && !url.includes("placeholder") && !!key;
}

/**
 * Collision-safe, human-readable reference, e.g. WR-2026-MJ4K2QZ8-7F3A9C.
 * Millisecond timestamp (base36) + 24 random bits from the CSPRNG.
 */
export function generateWarrantyReference(prefix: "WR" | "CLM"): string {
  const year = new Date().getFullYear();
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${year}-${ts}-${rand}`;
}

/** Shown for both "order not found" and "email does not match" so lookups can't enumerate orders. */
export const ORDER_NOT_MATCHED_MESSAGE =
  "We couldn't match that order number and email. Please check your order confirmation or contact support.";
const ORDER_CHECK_UNAVAILABLE_MESSAGE =
  "We couldn't verify your order right now. Please try again shortly or contact support.";

function getAdminClient() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    "https://placeholder-treel.supabase.co"
  ).replace(/^['"]|['"]$/g, "");
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "placeholder-key"
  ).replace(/^['"]|['"]$/g, "");
  return createClient(url, key, { auth: { persistSession: false } });
}

const STORE_PATH = path.join(process.cwd(), "src", "lib", "data", "warranties-store.json");

export const SEED_WARRANTIES: WarrantyRecord[] = [
  {
    _id: "wr_seed_001",
    registrationId: "WR-2026-98241",
    type: "registration",
    orderId: "677dffae1d7ae23c288e0924",
    customerEmail: "akash@patilmail.com",
    customerName: "Akash Patil",
    customerPhone: "+91 98201 12345",
    productName: "Personal TPMS (4-Tyre Kit)",
    productCategory: "Personal TPMS",
    coverageDuration: "12 Months (1 Year)",
    coverageStatus: "Active",
    purchaseDate: "2026-01-08",
    registeredAt: "2026-01-08T10:15:00.000Z",
    status: "Approved",
    adminNotes: "Auto-verified against online order #677dffae1d7ae23c288e0924.",
    createdAt: "2026-01-08T10:15:00.000Z",
    updatedAt: "2026-01-08T10:15:00.000Z",
  },
  {
    _id: "wr_seed_002",
    registrationId: "WR-2026-44120",
    type: "registration",
    orderId: "TR-98241",
    customerEmail: "vikram.singh@gmail.com",
    customerName: "Vikram Singh",
    customerPhone: "+91 94140 88219",
    productName: "Personal TPMS (4-Tyre Kit)",
    productCategory: "Personal TPMS",
    coverageDuration: "12 Months (1 Year)",
    coverageStatus: "Active",
    purchaseDate: "2026-02-14",
    registeredAt: "2026-02-15T14:30:00.000Z",
    status: "Active",
    adminNotes: "Dealer invoice registration (Authorized Pune Hub). Approved.",
    createdAt: "2026-02-15T14:30:00.000Z",
    updatedAt: "2026-02-15T14:30:00.000Z",
  },
  {
    _id: "clm_seed_001",
    registrationId: "CLM-2026-77312",
    type: "claim",
    orderId: "TR-87214",
    customerEmail: "rahul.deshmukh@outlook.com",
    customerName: "Rahul Deshmukh",
    customerPhone: "+91 98902 44321",
    productName: "Personal TPMS (4-Tyre Kit)",
    productCategory: "Personal TPMS",
    coverageDuration: "12 Months (1 Year)",
    coverageStatus: "Active",
    claimIssueType: "Sensor not working",
    claimDescription: "Rear-left internal sensor stopped transmitting pressure readings after 4 months. Changed valve cap but display shows sensor offline.",
    claimResolution: "Replacement",
    registeredAt: "2026-03-01T09:45:00.000Z",
    status: "Under Review",
    adminNotes: "Customer sent photo of sensor ID. Replacement unit dispatched via Shiprocket.",
    createdAt: "2026-03-01T09:45:00.000Z",
    updatedAt: "2026-03-02T11:20:00.000Z",
  },
];

function readLocalStore(): WarrantyRecord[] {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error("readLocalStore error in warranty-storage:", err);
  }

  // Initialize with seed items if missing or empty
  try {
    const dir = path.dirname(STORE_PATH);
    if (isLocalStoreWritable() && !fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    writeLocalStoreFile(STORE_PATH, JSON.stringify(SEED_WARRANTIES, null, 2));
  } catch (initErr) {
    console.error("Failed to initialize warranties-store.json:", initErr);
  }
  return SEED_WARRANTIES;
}

function writeLocalStore(items: WarrantyRecord[]): void {
  try {
    const dir = path.dirname(STORE_PATH);
    if (isLocalStoreWritable() && !fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    writeLocalStoreFile(STORE_PATH, JSON.stringify(items, null, 2));
  } catch (err) {
    console.error("writeLocalStore error in warranty-storage:", err);
  }
}

function normalizeWarranty(item: any): WarrantyRecord {
  const type = item.type === "claim" ? "claim" : "registration";
  const now = new Date().toISOString();
  const regId =
    item.registrationId ||
    (type === "claim"
      ? generateWarrantyReference("CLM")
      : generateWarrantyReference("WR"));

  return {
    _id: item._id || item.id || `wr_${Date.now()}_${randomBytes(6).toString("hex")}`,
    registrationId: regId,
    type,
    orderId: (item.orderId || item.order_id || "").trim(),
    customerEmail: (item.customerEmail || item.email || item.work_email || "").trim().toLowerCase(),
    customerName: item.customerName || item.fullName || item.name || undefined,
    customerPhone: item.customerPhone || item.phone || item.mobile || undefined,
    productName: item.productName || item.product || "Personal TPMS (4-Tyre Kit)",
    productCategory: item.productCategory || "Personal TPMS",
    coverageDuration: item.coverageDuration || "12 Months (1 Year)",
    coverageStatus: item.coverageStatus === "Expired" ? "Expired" : "Active",
    purchaseDate: item.purchaseDate || undefined,
    registeredAt: item.registeredAt || item.createdAt || now,
    claimIssueType: item.claimIssueType || item.issueType || undefined,
    claimDescription: item.claimDescription || item.description || item.message || undefined,
    claimResolution: item.claimResolution || item.resolution || undefined,
    status: (item.status as WarrantyStatus) || (type === "claim" ? "Pending Review" : "Submitted"),
    adminNotes: item.adminNotes || undefined,
    reviewedBy: item.reviewedBy || undefined,
    reviewedAt: item.reviewedAt || undefined,
    createdAt: item.createdAt || now,
    updatedAt: item.updatedAt || now,
  };
}

/**
 * Retrieves all warranty records from local storage and Supabase backup.
 */
export async function getAllWarranties(): Promise<WarrantyRecord[]> {
  const localItems = readLocalStore();

  try {
    const supabase = getAdminClient();
    const res = await supabase
      .from("TreelEcommerce.t_test")
      .select("*")
      .eq("testKey", "treel_warranty");

    if (!res.error && res.data && res.data.length > 0) {
      const synced: WarrantyRecord[] = [];
      for (const row of res.data) {
        try {
          if (row.item) {
            synced.push(normalizeWarranty(JSON.parse(row.item)));
          }
        } catch {}
      }
      if (synced.length > 0) {
        const map = new Map<string, WarrantyRecord>();
        localItems.forEach((it) => map.set(it._id, it));
        synced.forEach((it) => map.set(it._id, it));
        const merged = Array.from(map.values()).sort(
          (a, b) => new Date(b.registeredAt).getTime() - new Date(a.registeredAt).getTime()
        );
        writeLocalStore(merged);
        return merged;
      }
    }
  } catch (err) {
    console.error("getAllWarranties database error:", err);
  }

  return localItems.sort(
    (a, b) => new Date(b.registeredAt).getTime() - new Date(a.registeredAt).getTime()
  );
}

/**
 * Retrieves a single warranty record by ID or registrationId.
 */
export async function getWarrantyById(id: string): Promise<WarrantyRecord | null> {
  const cleanId = (id || "").trim();
  const all = await getAllWarranties();
  return (
    all.find(
      (w) =>
        w._id === cleanId ||
        w.registrationId.toLowerCase() === cleanId.toLowerCase()
    ) || null
  );
}

/**
 * Verifies if an order exists in Supabase checkouts collection.
 */
export async function verifyOrderForWarranty(
  orderId: string,
  email: string
): Promise<{
  verified: boolean;
  orderFound: boolean;
  productTitle: string;
  customerName?: string;
  orderDate?: string;
  message?: string;
}> {
  const cleanOrderId = (orderId || "").trim();
  const cleanEmail = (email || "").trim().toLowerCase();

  if (!cleanOrderId || !cleanEmail) {
    return {
      verified: false,
      orderFound: false,
      productTitle: "Personal TPMS (4-Tyre Kit)",
      message: "Order ID and Email address are required.",
    };
  }

  const failure = (message: string) => ({
    verified: false,
    orderFound: false,
    productTitle: "Personal TPMS (4-Tyre Kit)",
    message,
  });

  // Fail closed: without the order database nothing can be verified.
  if (!isSupabaseConfigured()) {
    console.warn("verifyOrderForWarranty: Supabase is not configured; cannot verify orders.");
    return failure(ORDER_CHECK_UNAVAILABLE_MESSAGE);
  }

  try {
    const supabase = getAdminClient();
    // Look up by order ID only (parameterised .eq — never interpolate input into .or()),
    // then require the email on that order to match before revealing anything about it.
    const res = await supabase
      .from("TreelEcommerce.checkouts")
      .select("*")
      .eq("_id", cleanOrderId)
      .limit(1);

    if (res.error) {
      console.error("verifyOrderForWarranty lookup error:", res.error);
      return failure(ORDER_CHECK_UNAVAILABLE_MESSAGE);
    }

    const order = res.data && res.data.length > 0 ? res.data[0] : null;
    const emailMatches =
      !!order && typeof order.contact === "string" && order.contact.trim().toLowerCase() === cleanEmail;

    // Same response for "no such order" and "wrong email" so this can't be used to enumerate orders.
    if (!order || !emailMatches) {
      return failure(ORDER_NOT_MATCHED_MESSAGE);
    }

    const title = order["cartData[0].title"] || order["cartData[1].title"];
    const customerName = `${order.firstname || ""} ${order.lastname || ""}`.trim() || undefined;
    return {
      verified: true,
      orderFound: true,
      productTitle: typeof title === "string" && title.trim() ? title : "Personal TPMS (4-Tyre Kit)",
      customerName,
      orderDate: order.date,
      message: "Order verified from Treel purchase records.",
    };
  } catch (err) {
    console.error("verifyOrderForWarranty lookup error:", err);
    return failure(ORDER_CHECK_UNAVAILABLE_MESSAGE);
  }
}

/**
 * Saves a new or updated warranty record into local store and Supabase.
 */
export async function saveWarranty(
  data: Partial<WarrantyRecord>
): Promise<{ success: boolean; data?: WarrantyRecord; error?: string }> {
  const orderId = (data.orderId || "").trim();
  const customerEmail = (data.customerEmail || "").trim().toLowerCase();

  if (!orderId) {
    return { success: false, error: "Order ID is required." };
  }
  if (!customerEmail || !customerEmail.includes("@")) {
    return { success: false, error: "A valid email address is required." };
  }

  const all = await getAllWarranties();
  const now = new Date().toISOString();
  const id = data._id || `wr_${Date.now()}_${randomBytes(6).toString("hex")}`;
  const existing = all.find((w) => w._id === id || (w.registrationId && w.registrationId === data.registrationId));

  const normalized = normalizeWarranty({
    ...existing,
    ...data,
    _id: id,
    orderId,
    customerEmail,
    updatedAt: now,
    createdAt: existing?.createdAt || now,
    registeredAt: existing?.registeredAt || now,
  });

  const saveFailed = { success: false, error: "We couldn't save your warranty record. Please try again." };

  // 1. Supabase (source of truth). supabase-js reports failures via `error`; it does not throw.
  if (isSupabaseConfigured()) {
    try {
      const supabase = getAdminClient();
      const { error } = await supabase.from("TreelEcommerce.t_test").upsert({
        _id: normalized._id,
        testKey: "treel_warranty",
        item: JSON.stringify(normalized),
        qty: normalized.status,
      });
      if (error) {
        console.error("saveWarranty Supabase error:", error);
        return saveFailed;
      }
    } catch (err) {
      console.error("saveWarranty Supabase error:", err);
      return saveFailed;
    }
  } else if (!isLocalStoreWritable()) {
    // No database and a read-only filesystem: nothing would actually be persisted.
    console.error("saveWarranty: Supabase not configured and local store is read-only.");
    return saveFailed;
  }

  // 2. Local store mirror (also the only store when Supabase is not configured).
  try {
    const localList = readLocalStore();
    const idx = localList.findIndex((w) => w._id === id);
    if (idx >= 0) {
      localList[idx] = normalized;
    } else {
      localList.unshift(normalized);
    }
    writeLocalStore(localList);
  } catch (err) {
    console.error("saveWarranty local store error:", err);
    if (!isSupabaseConfigured()) return saveFailed;
  }

  return { success: true, data: normalized };
}

/**
 * Registers a warranty from customer submission.
 */
export async function registerWarrantySubmission(payload: {
  orderId: string;
  customerEmail: string;
  customerName?: string;
  customerPhone?: string;
  productName?: string;
  purchaseDate?: string;
}): Promise<{
  success: boolean;
  data?: WarrantyRecord;
  error?: string;
  isDuplicate?: boolean;
  /** True when the order/email could not be verified (route should answer 4xx, not 5xx). */
  unverified?: boolean;
}> {
  const orderId = (payload.orderId || "").trim();
  const email = (payload.customerEmail || "").trim().toLowerCase();

  if (!orderId) return { success: false, error: "Order ID is required." };
  if (!email || !email.includes("@")) return { success: false, error: "A valid email address is required." };

  // Server-side order verification (the client-side verify step alone is not trusted).
  // Orders bought offline (dealers, fitment centres, marketplaces) are not in the online checkout
  // table, so an unmatched order is accepted for manual review instead of being rejected. Only
  // online orders that match on order ID + email are auto-approved (TREEL-QA-004). If the order
  // database itself is unavailable, the customer is asked to retry.
  const verification = await verifyOrderForWarranty(orderId, email);
  if (!verification.verified && verification.message !== ORDER_NOT_MATCHED_MESSAGE) {
    return { success: false, unverified: true, error: verification.message || ORDER_CHECK_UNAVAILABLE_MESSAGE };
  }

  // Check duplicate registration for the exact same orderId and email
  const all = await getAllWarranties();
  const existing = all.find(
    (w) =>
      w.type === "registration" &&
      w.orderId.toLowerCase() === orderId.toLowerCase() &&
      w.customerEmail.toLowerCase() === email.toLowerCase()
  );

  if (existing) {
    return {
      success: true,
      data: existing,
      isDuplicate: true,
    };
  }

  const registrationId = generateWarrantyReference("WR");
  // Auto-approve only when the order was found and the email matched; otherwise leave for review.
  const autoApproved = verification.verified && verification.orderFound;
  const orderDate =
    typeof verification.orderDate === "string" && !Number.isNaN(Date.parse(verification.orderDate))
      ? new Date(verification.orderDate).toISOString().split("T")[0]
      : undefined;

  return await saveWarranty({
    type: "registration",
    registrationId,
    orderId,
    customerEmail: email,
    customerName: payload.customerName || verification.customerName || email.split("@")[0],
    customerPhone: payload.customerPhone,
    // Prefer the product on the verified order over the client-supplied name.
    productName: verification.orderFound
      ? verification.productTitle
      : payload.productName || "Personal TPMS (4-Tyre Kit)",
    productCategory: "Personal TPMS",
    coverageDuration: "12 Months (1 Year)",
    coverageStatus: "Active",
    purchaseDate: payload.purchaseDate || orderDate || new Date().toISOString().split("T")[0],
    status: autoApproved ? "Approved" : "Pending Review",
    adminNotes: autoApproved
      ? `Auto-verified against online order #${orderId}.`
      : "Order not matched to an online order (order ID + email). Verify proof of purchase before approving.",
  });
}

/**
 * Submits a warranty claim from customer.
 */
export async function submitWarrantyClaimSubmission(payload: {
  orderId: string;
  customerEmail: string;
  claimIssueType: string;
  claimDescription: string;
  claimResolution?: string;
  customerName?: string;
  customerPhone?: string;
}): Promise<{
  success: boolean;
  data?: WarrantyRecord;
  error?: string;
  /** True when the order/email could not be verified (route should answer 4xx, not 5xx). */
  unverified?: boolean;
}> {
  const orderId = (payload.orderId || "").trim();
  const email = (payload.customerEmail || "").trim().toLowerCase();
  const issue = (payload.claimIssueType || "").trim();
  const desc = (payload.claimDescription || "").trim();

  if (!orderId) return { success: false, error: "Order ID is required." };
  if (!email || !email.includes("@")) return { success: false, error: "A valid email address is required." };
  if (!desc) return { success: false, error: "Issue description is required." };

  // Server-side order verification (the client-side verify step alone is not trusted).
  // Claims are always reviewed manually; unmatched (offline) orders are flagged for staff.
  const verification = await verifyOrderForWarranty(orderId, email);
  if (!verification.verified && verification.message !== ORDER_NOT_MATCHED_MESSAGE) {
    return { success: false, unverified: true, error: verification.message || ORDER_CHECK_UNAVAILABLE_MESSAGE };
  }

  const registrationId = generateWarrantyReference("CLM");

  return await saveWarranty({
    type: "claim",
    registrationId,
    orderId,
    customerEmail: email,
    customerName: payload.customerName || verification.customerName || email.split("@")[0],
    customerPhone: payload.customerPhone,
    productName: verification.productTitle || "Personal TPMS (4-Tyre Kit)",
    productCategory: "Personal TPMS",
    coverageDuration: "12 Months (1 Year)",
    coverageStatus: "Active",
    claimIssueType: issue || "Sensor not working",
    claimDescription: desc,
    claimResolution: payload.claimResolution || "Replacement",
    status: "Pending Review",
    adminNotes: verification.verified
      ? "New claim submitted through personal support portal (order verified)."
      : "New claim submitted through personal support portal. Order not matched to an online order; verify proof of purchase.",
  });
}

/**
 * Updates a warranty record status.
 */
export async function updateWarrantyStatus(
  id: string,
  status: WarrantyStatus,
  adminNotes?: string,
  reviewer?: string
): Promise<{ success: boolean; data?: WarrantyRecord; error?: string }> {
  const item = await getWarrantyById(id);
  if (!item) {
    return { success: false, error: "Warranty record not found." };
  }

  const patch: Partial<WarrantyRecord> = {
    ...item,
    status,
    adminNotes: adminNotes !== undefined ? adminNotes : item.adminNotes,
    reviewedBy: reviewer || item.reviewedBy || "Admin",
    reviewedAt: new Date().toISOString(),
  };

  return await saveWarranty(patch);
}

/**
 * Deletes a warranty record.
 */
export async function deleteWarranty(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const cleanId = (id || "").trim();
  if (!cleanId) return { success: false, error: "Warranty ID required." };

  const all = readLocalStore();
  const target = all.find(
    (w) => w._id === cleanId || w.registrationId === cleanId
  );
  if (!target) {
    return { success: false, error: "Warranty record not found." };
  }

  const filtered = all.filter((w) => w._id !== target._id);
  writeLocalStore(filtered);

  // Supabase delete
  try {
    const supabase = getAdminClient();
    await supabase
      .from("TreelEcommerce.t_test")
      .delete()
      .eq("testKey", "treel_warranty")
      .eq("_id", target._id);
  } catch (err) {
    console.warn("deleteWarranty Supabase warning:", err);
  }

  return { success: true };
}

