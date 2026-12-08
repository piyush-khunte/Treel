import { isSurakshaProductOrItem } from "@/lib/commerce/brand-validator";
import { getAllProducts, mapMongoToPersonal } from "@/lib/commerce/product-storage";
import {
  PERSONAL_PRODUCTS,
  getPersonalProductBySlug,
  type PersonalProduct,
} from "@/lib/data/personal-products";
import PersonalProductClient from "./product-client";

// Catalogue edits in admin do not revalidate this path, so render per request
// (matches the no-store behaviour of /api/products).
export const dynamic = "force-dynamic";

const isSuraksha = (p: PersonalProduct) => p.brand === "suraksha" || isSurakshaProductOrItem(p);

async function resolveProduct(slugParam: string | undefined): Promise<PersonalProduct | null> {
  const fallback = PERSONAL_PRODUCTS[0] || null;
  if (!slugParam) return fallback;

  let clean = slugParam;
  try {
    clean = decodeURIComponent(slugParam);
  } catch {
    // keep raw value if it is not valid URI encoding
  }
  clean = clean.trim().toLowerCase();

  try {
    const live = (await getAllProducts(true, "personal")).map(mapMongoToPersonal);
    const found = live.find(
      (p) => (p.slug || "").toLowerCase() === clean || (p.id || "").toLowerCase() === clean
    );
    if (found && !isSuraksha(found)) return found;
  } catch (error) {
    console.error("[Personal Product] product load failed, using static catalogue:", error);
  }

  const local = getPersonalProductBySlug(slugParam);
  return local && !isSuraksha(local) ? local : fallback;
}

export default async function PersonalProductPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string | string[] }>;
}) {
  const { slug } = await searchParams;
  const product = await resolveProduct(Array.isArray(slug) ? slug[0] : slug);
  return <PersonalProductClient product={product} />;
}
