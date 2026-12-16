import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { BUCKETS, publicUrl } from "@/lib/storage";
import { createPublicClient } from "@/lib/supabase/public";
import type { CategoryRow, CollectionRow, ProductImageRow, ProductRow, ProductVariantRow, StoreSettingsRow } from "@/lib/supabase/rows";
import {
  CARD_SELECT,
  DETAIL_SELECT,
  STORE_DEFAULTS,
  mapCard,
  mapDetail,
  mapSettings,
  mapTaxon,
  type CardRow,
  type DetailRow,
} from "./mappers";
import { cleanSearchTerm } from "./params";
import {
  DEFAULT_PAGE_SIZE,
  type CustomTemplate,
  type PreviewProduct,
  type PreviewVariant,
  type ProductCardData,
  type ProductDetailData,
  type ProductFilters,
  type ProductPage,
  type ProductSort,
  type ProductType,
  type StoreSettings,
  type Taxon,
} from "./types";

/**
 * Public catalogue reads.
 *
 * Every function here runs with the anonymous, cookie-less client, so Row Level
 * Security alone decides what is visible (published products, active variants).
 * Results are cached and tagged; admin Server Actions call updateTag("catalog" |
 * "settings") so changes show up immediately.
 *
 * A failed read (for instance the migrations are not applied yet) is logged and
 * returned as an empty result with a very short cache lifetime, so it heals
 * itself as soon as the database is healthy again.
 */

function logFailure(what: string, error: unknown) {
  const detail = error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : String(error);
  console.error(`[catalog] ${what} failed: ${detail}`);
}

// ---------------------------------------------------------------------------
// Store settings
// ---------------------------------------------------------------------------

export async function getStoreSettings(): Promise<StoreSettings> {
  "use cache";
  cacheTag("settings");

  const { data, error } = await createPublicClient().from("store_settings").select("*").maybeSingle<StoreSettingsRow>();
  if (error || !data) {
    if (error) logFailure("store_settings", error);
    cacheLife("seconds");
    return STORE_DEFAULTS;
  }
  cacheLife("minutes");
  return mapSettings(data);
}

// ---------------------------------------------------------------------------
// Categories and collections
// ---------------------------------------------------------------------------

/** Counts how many visible products belong to each category / collection. */
async function countBy(table: "products" | "product_collections", column: "category_id" | "collection_id"): Promise<Map<string, number> | null> {
  const supabase = createPublicClient();
  // Personalised-print templates are never shop items, so they must not inflate the numbers.
  const { data, error } =
    table === "products"
      ? await supabase.from("products").select("category_id").eq("is_custom_template", false).limit(5000)
      : await supabase.from("product_collections").select("collection_id").limit(5000);
  if (error) {
    logFailure(`${table} counts`, error);
    return null;
  }
  const counts = new Map<string, number>();
  for (const row of (data ?? []) as unknown as Record<string, string | null>[]) {
    const id = row[column];
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export async function listCategories(): Promise<Taxon[]> {
  "use cache";
  cacheTag("catalog");

  const { data, error } = await createPublicClient()
    .from("categories")
    .select("*")
    .order("sort_order")
    .order("name")
    .overrideTypes<CategoryRow[], { merge: false }>();
  if (error || !data) {
    if (error) logFailure("categories", error);
    cacheLife("seconds");
    return [];
  }
  const counts = (await countBy("products", "category_id")) ?? new Map<string, number>();
  cacheLife("minutes");
  return data.map((row) => mapTaxon(row, counts.get(row.id) ?? 0));
}

export async function listCollections(): Promise<Taxon[]> {
  "use cache";
  cacheTag("catalog");

  const { data, error } = await createPublicClient()
    .from("collections")
    .select("*")
    .order("sort_order")
    .order("name")
    .overrideTypes<CollectionRow[], { merge: false }>();
  if (error || !data) {
    if (error) logFailure("collections", error);
    cacheLife("seconds");
    return [];
  }
  const counts = (await countBy("product_collections", "collection_id")) ?? new Map<string, number>();
  cacheLife("minutes");
  return data.map((row) => mapTaxon(row, counts.get(row.id) ?? 0));
}

// ---------------------------------------------------------------------------
// Product lists
// ---------------------------------------------------------------------------

const SORTS: Record<ProductSort, { column: string; ascending: boolean; nullsFirst?: boolean }[]> = {
  featured: [
    { column: "is_featured", ascending: false },
    { column: "sort_order", ascending: true },
    { column: "published_at", ascending: false, nullsFirst: false },
  ],
  newest: [{ column: "published_at", ascending: false, nullsFirst: false }],
  "price-asc": [{ column: "price_from_cents", ascending: true }],
  "price-desc": [{ column: "price_from_cents", ascending: false }],
  name: [{ column: "name", ascending: true }],
};

async function queryProducts(f: ProductFilters, page: number): Promise<{ rows: CardRow[]; total: number } | { outOfRange: true } | null> {
  const pageSize = f.pageSize ?? DEFAULT_PAGE_SIZE;

  let select: string = CARD_SELECT;
  if (f.category) select = select.replace("categories(slug,name)", "categories!inner(slug,name)");
  if (f.collection) select += ",product_collections!inner(collection_id,collections!inner(slug))";

  // Personalised-print templates only carry sizes and prices for /create; they are never shop items.
  let query = createPublicClient().from("products").select(select, { count: "exact" }).eq("is_custom_template", false);
  if (f.type) query = query.eq("product_type", f.type);
  if (f.featuredOnly) query = query.eq("is_featured", true);
  if (f.category) query = query.eq("categories.slug", f.category);
  if (f.collection) query = query.eq("product_collections.collections.slug", f.collection);
  if (f.minPriceCents != null) query = query.gte("price_from_cents", f.minPriceCents);
  if (f.maxPriceCents != null) query = query.lte("price_from_cents", f.maxPriceCents);

  const term = cleanSearchTerm(f.q);
  if (term) {
    const pattern = `"*${term}*"`;
    query = query.or(["name", "name_ar", "tagline", "description"].map((c) => `${c}.ilike.${pattern}`).join(","));
  }

  for (const o of SORTS[f.sort ?? "featured"]) {
    query = query.order(o.column, { ascending: o.ascending, nullsFirst: o.nullsFirst });
  }
  query = query.order("id");

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1).overrideTypes<CardRow[], { merge: false }>();
  if (error) {
    if (error.code === "PGRST103") return { outOfRange: true }; // page beyond the last one
    logFailure("products", error);
    return null;
  }
  return { rows: data ?? [], total: count ?? data?.length ?? 0 };
}

function emptyPage(f: ProductFilters, page: number): ProductPage {
  return { items: [], total: 0, page, pageCount: 0, pageSize: f.pageSize ?? DEFAULT_PAGE_SIZE };
}

export async function listProducts(filters: ProductFilters): Promise<ProductPage> {
  "use cache";
  cacheTag("catalog");

  const pageSize = filters.pageSize ?? DEFAULT_PAGE_SIZE;
  let page = Math.max(1, Math.floor(filters.page ?? 1));
  let result = await queryProducts(filters, page);
  if (result && "outOfRange" in result) {
    page = 1;
    result = await queryProducts(filters, 1);
  }
  if (!result || "outOfRange" in result) {
    cacheLife("seconds");
    return emptyPage(filters, page);
  }
  cacheLife("minutes");
  const now = Date.now();
  return {
    items: result.rows.map((row) => mapCard(row, now)),
    total: result.total,
    page,
    pageCount: Math.max(1, Math.ceil(result.total / pageSize)),
    pageSize,
  };
}

// ---------------------------------------------------------------------------
// One product
// ---------------------------------------------------------------------------

export type ProductLookup = { status: "found"; product: ProductDetailData } | { status: "missing" } | { status: "error" };

export async function getProductBySlug(slug: string): Promise<ProductLookup> {
  "use cache";
  cacheTag("catalog");

  const { data, error } = await createPublicClient()
    .from("products")
    .select(DETAIL_SELECT)
    .eq("slug", slug)
    .eq("is_published", true)
    .eq("is_custom_template", false)
    .maybeSingle()
    .overrideTypes<DetailRow, { merge: false }>();
  if (error) {
    logFailure(`product ${slug}`, error);
    cacheLife("seconds");
    return { status: "error" };
  }
  if (!data) {
    cacheLife("seconds");
    return { status: "missing" };
  }
  cacheLife("minutes");
  return { status: "found", product: mapDetail(data, Date.now()) };
}

/** Same category first, then other products of the same type. Never includes the product itself. */
export async function getRelatedProducts(productId: string, categoryId: string | null, productType: ProductType): Promise<ProductCardData[]> {
  "use cache";
  cacheTag("catalog");

  const supabase = createPublicClient();
  const wanted = 4;
  const found: CardRow[] = [];

  if (categoryId) {
    const { data, error } = await supabase
      .from("products")
      .select(CARD_SELECT)
      .eq("category_id", categoryId)
      .eq("is_custom_template", false)
      .neq("id", productId)
      .order("is_featured", { ascending: false })
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(wanted)
      .overrideTypes<CardRow[], { merge: false }>();
    if (error) logFailure("related (category)", error);
    found.push(...(data ?? []));
  }
  if (found.length < wanted) {
    const { data, error } = await supabase
      .from("products")
      .select(CARD_SELECT)
      .eq("product_type", productType)
      .eq("is_custom_template", false)
      .neq("id", productId)
      .order("is_featured", { ascending: false })
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(wanted + found.length)
      .overrideTypes<CardRow[], { merge: false }>();
    if (error) logFailure("related (type)", error);
    const seen = new Set(found.map((r) => r.id));
    for (const row of data ?? []) {
      if (found.length >= wanted) break;
      if (!seen.has(row.id)) found.push(row);
    }
  }
  cacheLife("minutes");
  const now = Date.now();
  return found.map((row) => mapCard(row, now));
}

// ---------------------------------------------------------------------------
// "Try it in your space" and "Create your own artwork"
// ---------------------------------------------------------------------------

const PREVIEW_SELECT =
  "id,slug,name,product_type,artwork_path,is_featured,sort_order," +
  "product_images(path,sort_order)," +
  "product_variants(id,size_label,material,width_mm,height_mm,price_cents,sort_order)";

type PreviewRow = Pick<ProductRow, "id" | "slug" | "name" | "product_type" | "artwork_path" | "is_featured" | "sort_order"> & {
  product_images: Pick<ProductImageRow, "path" | "sort_order">[];
  product_variants: Pick<ProductVariantRow, "id" | "size_label" | "material" | "width_mm" | "height_mm" | "price_cents" | "sort_order">[];
};

const mapPreviewVariants = (rows: PreviewRow["product_variants"]): PreviewVariant[] =>
  [...rows]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((v) => ({
      id: v.id,
      sizeLabel: v.size_label,
      material: v.material,
      widthMm: v.width_mm,
      heightMm: v.height_mm,
      priceCents: v.price_cents,
    }));

/** Published, orderable products with artwork to composite. Their artwork files are public (same as the shop photos). */
export async function listPreviewProducts(): Promise<PreviewProduct[]> {
  "use cache";
  cacheTag("catalog");

  const { data, error } = await createPublicClient()
    .from("products")
    .select(PREVIEW_SELECT)
    .eq("is_custom_template", false)
    .order("is_featured", { ascending: false })
    .order("sort_order")
    .order("name")
    .limit(200)
    .overrideTypes<PreviewRow[], { merge: false }>();
  if (error || !data) {
    if (error) logFailure("preview products", error);
    cacheLife("seconds");
    return [];
  }
  cacheLife("minutes");
  return data.flatMap((row) => {
    const photos = [...(row.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
    const imageUrl = publicUrl(BUCKETS.productImages, photos[0]?.path);
    const artworkUrl = publicUrl(BUCKETS.productImages, row.artwork_path) ?? imageUrl;
    const variants = mapPreviewVariants(row.product_variants ?? []);
    if (!artworkUrl || !imageUrl || variants.length === 0) return [];
    return [{ id: row.id, slug: row.slug, name: row.name, productType: row.product_type, artworkUrl, imageUrl, variants }];
  });
}

/** The published template product for personalised prints of a type, if the owner has set one up. */
export async function getCustomTemplate(type: ProductType): Promise<CustomTemplate | null> {
  "use cache";
  cacheTag("catalog");

  const { data, error } = await createPublicClient()
    .from("products")
    .select(PREVIEW_SELECT)
    .eq("is_custom_template", true)
    .eq("product_type", type)
    .order("sort_order")
    .limit(1)
    .maybeSingle()
    .overrideTypes<PreviewRow, { merge: false }>();
  if (error) {
    logFailure(`custom template (${type})`, error);
    cacheLife("seconds");
    return null;
  }
  cacheLife("minutes");
  if (!data) return null;
  const variants = mapPreviewVariants(data.product_variants ?? []);
  return variants.length ? { productId: data.id, slug: data.slug, name: data.name, productType: data.product_type, variants } : null;
}

/** Slugs + last-modified dates for the sitemap. */
export async function listSitemapEntries(): Promise<{ products: { slug: string; updatedAt: string }[]; collections: { slug: string }[] }> {
  "use cache";
  cacheTag("catalog");

  const supabase = createPublicClient();
  const [products, collections] = await Promise.all([
    supabase.from("products").select("slug,updated_at").eq("is_custom_template", false).order("updated_at", { ascending: false }).limit(5000),
    supabase.from("collections").select("slug").limit(500),
  ]);
  if (products.error || collections.error) {
    logFailure("sitemap", products.error ?? collections.error);
    cacheLife("seconds");
    return { products: [], collections: [] };
  }
  cacheLife("hours");
  return {
    products: (products.data ?? []).map((p) => ({ slug: p.slug, updatedAt: p.updated_at })),
    collections: (collections.data ?? []).map((c) => ({ slug: c.slug })),
  };
}
