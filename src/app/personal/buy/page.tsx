import { getAllProducts, mapMongoToPersonal } from "@/lib/commerce/product-storage";
import { PERSONAL_PRODUCTS, type PersonalProduct } from "@/lib/data/personal-products";
import PersonalBuyClient from "./buy-client";

// Catalogue edits in admin do not revalidate this path, so render per request
// (matches the no-store behaviour of /api/products).
export const dynamic = "force-dynamic";

async function loadProducts(): Promise<PersonalProduct[]> {
  try {
    const products = (await getAllProducts(true, "personal")).map(mapMongoToPersonal);
    return products.length > 0 ? products : PERSONAL_PRODUCTS;
  } catch (error) {
    console.error("[Personal Buy] product load failed, using static catalogue:", error);
    return PERSONAL_PRODUCTS;
  }
}

export default async function PersonalBuyPage() {
  return <PersonalBuyClient products={await loadProducts()} />;
}
