// TypeScript Types for Treel Admin Panel
// Aligned with the migrated Supabase schema (TreelEcommerce.*)

export type ProductBrand = "personal" | "suraksha";

export interface MongoProduct {
  _id: string;
  title: string;
  brand?: ProductBrand | string;
  brand_scope?: string;
  price: number;
  saleprice: number | null;
  category: string;
  editorValue?: string;
  description?: string;
  slug: string;
  image: string;
  image2?: string;
  image3?: string;
  image4?: string;
  image5?: string;
  galleryImage1?: string;
  galleryImage2?: string;
  boxpoint?: string;
  stepone?: string;
  steptwo?: string;
  stepthree?: string;
  stepfour?: string;
  stepdescription1?: string;
  stepdescription2?: string;
  stepdescription3?: string;
  stepdescription4?: string;
  couponamount?: string | number | null;
  couponcode?: string | null;
  productsku?: string;
  date?: string;
  status?: string;
  stock?: number;
  __v?: number;
}

export interface MongoCartItem {
  id?: string;
  title: string;
  description?: string;
  image?: string;
  category?: string;
  originalPrice?: string | number;
  price: string | number;
  quantity: string | number;
  productsku?: string;
  saleprice?: string | number | null;
  couponcode?: string | null;
  couponamount?: string | number | null;
  couponMessage?: string;
  saveAmount?: string | number;
}

export interface MongoCheckout {
  _id: string;
  firstname: string;
  lastname: string;
  contact?: string;
  phone: string | number;
  address: string;
  addressoptional?: string;
  city: string;
  state: string;
  pin: string | number;
  country: string;
  price: string | number;
  status: string;
  date?: string;
  __v?: number;
  cartData?: MongoCartItem[];
  shiprocket_order_id?: number | string;
  shiprocket_shipment_id?: number | string;
  awb_code?: string;
  courier_name?: string;
  tracking_url?: string;
  shiprocket_sync_state?: 'synced' | 'sync_failed';
  shiprocket_sync_error?: string;
  shipping_status?: string;
}

export interface MongoPayment {
  _id: string;
  payment_id: string;
  order_id: string;
  amount: number;
  customer_name: string;
  product_name: string;
  created_at?: string;
  createdAt?: string;
  updatedAt?: string;
  __v?: number;
}

export interface ArticleSection {
  id?: string;
  heading: string;
  content?: string;
  paragraphs?: string[];
  order?: number;
}

export interface MongoBlog {
  _id: string;
  title: string;
  subtitle?: string;
  slug: string;
  description: string;
  blogContent: string;
  sections?: ArticleSection[];
  image: string;
  metatitle?: string;
  metadescription?: string;
  date?: string;
  author?: string;
  category?: string;
  status?: "Published" | "Draft";
  readTime?: string;
  tags?: string[];
  __v?: string | number;
}

export interface MongoAnnualReturn {
  _id: string;
  title: string;
  pdf: string;
  date: string;
  __v?: number;
}

export interface NoticeItem {
  _id: string;
  title: string;
  description: string;
  publishedDate?: string;
  status: "Published" | "Draft";
  category?: string;
  documentUrl?: string;
  document_url?: string;
  createdAt?: string;
  updatedAt?: string;
  __v?: number;
}

export type CouponCategory = "PERSONAL_TPMS" | "SURAKSHA";
export type CouponScope = "category" | "product";

export interface AdminCoupon {
  _id?: string;
  code: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  scope?: CouponScope;
  productId?: string | null;
  productTitle?: string | null;
  productSku?: string | null;
  productIds?: string[] | null;
  productSkus?: string[] | null;
  category: CouponCategory;
  minOrderValue?: number | null;
  maxDiscount?: number | null;
  startDate?: string | null;
  expiryDate?: string | null;
  maxUses?: number | null;
  usedCount?: number;
  status: "Active" | "Inactive";
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminConsentRecord {
  id: string;
  consentId: string;
  status: "Accepted" | "Rejected" | "Customized" | "Withdrawn";
  decision: "Accepted All" | "Rejected Non-Essential" | "Custom Preferences" | "Withdrawn";
  categories: string;
  rawCategories: {
    necessary: boolean;
    functional: boolean;
    analytics: boolean;
    marketing: boolean;
  };
  policyVersion: string;
  timestamp: string;
  formattedDate: string;
  withdrawnAt?: string | null;
  source?: string;
  pagePath?: string;
  updatedAt?: string;
  /** Services actually active for the granted categories when this decision was recorded. */
  activeServices?: string[];
  /** Server time the decision was received (authoritative; `timestamp` is the browser's claim). */
  recordedAt?: string;
  /** Earlier decisions for the same anonymous consent ID, oldest first. */
  history?: ConsentHistoryEntry[];
}

export interface ConsentHistoryEntry {
  status: AdminConsentRecord["status"];
  decision: AdminConsentRecord["decision"];
  rawCategories: AdminConsentRecord["rawCategories"];
  activeServices: string[];
  policyVersion: string;
  source?: string;
  pagePath?: string;
  recordedAt: string;
}

export type { 
  EventItemRecord, 
  EventAgendaItem, 
  EventSpeaker, 
  JobOpeningRecord,
  WhitepaperRecord,
  WhitepaperFormat
} from "./content";
