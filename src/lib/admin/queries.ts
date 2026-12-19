import "server-only";
import { newKey, type FormImage, type FormVariant, type PrintFileInfo, type ProductFormValues, type TaxonOption } from "@/components/admin/product-form-types";
import { getSupabaseEnv } from "@/lib/env";
import { centsToInput } from "@/lib/money";
import { BUCKETS, publicUrl } from "@/lib/storage";
import type {
  CategoryRow,
  CollectionRow,
  ProductFileRow,
  ProductImageRow,
  ProductRow,
  ProductVariantRow,
  StoreSettingsRow,
} from "@/lib/supabase/rows";
import { requireAdmin } from "./auth";

/**
 * Administrator reads. They use the signed-in administrator's own session, so
 * unpublished products and private tables are visible only because Row Level
 * Security recognises that session as an administrator.
 */

export const ADMIN_PAGE_SIZE = 20;

export interface AdminProductRow {
  id: string;
  slug: string;
  name: string;
  productType: "poster" | "sticker";
  isPublished: boolean;
  isFeatured: boolean;
  /** A template for "Create your own artwork": never listed in the shop, even when published. */
  isCustomTemplate: boolean;
  priceFromCents: number;
  variantCount: number;
  activeVariantCount: number;
  imageUrl: string | null;
  categoryName: string | null;
  updatedAt: string;
}

type ListRow = Pick<ProductRow, "id" | "slug" | "name" | "product_type" | "is_published" | "is_featured" | "is_custom_template" | "price_from_cents" | "updated_at"> & {
  categories: { name: string } | null;
  product_images: Pick<ProductImageRow, "path" | "sort_order">[];
  product_variants: Pick<ProductVariantRow, "id" | "is_active">[];
};

const LIST_SELECT =
  "id,slug,name,product_type,is_published,is_featured,is_custom_template,price_from_cents,updated_at," +
  "categories(name),product_images(path,sort_order),product_variants(id,is_active)";

function mapListRow(row: ListRow): AdminProductRow {
  const cover = [...row.product_images].sort((a, b) => a.sort_order - b.sort_order)[0];
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    productType: row.product_type,
    isPublished: row.is_published,
    isFeatured: row.is_featured,
    isCustomTemplate: row.is_custom_template,
    priceFromCents: row.price_from_cents,
    variantCount: row.product_variants.length,
    activeVariantCount: row.product_variants.filter((v) => v.is_active).length,
    imageUrl: publicUrl(BUCKETS.productImages, cover?.path),
    categoryName: row.categories?.name ?? null,
    updatedAt: row.updated_at,
  };
}

export async function adminListProducts(options: { q?: string; status?: "all" | "published" | "draft"; page?: number }) {
  const { supabase } = await requireAdmin();
  const page = Math.max(1, options.page ?? 1);
  const from = (page - 1) * ADMIN_PAGE_SIZE;

  let query = supabase.from("products").select(LIST_SELECT, { count: "exact" }).order("updated_at", { ascending: false });
  if (options.status === "published") query = query.eq("is_published", true);
  if (options.status === "draft") query = query.eq("is_published", false);
  const term = (options.q ?? "").replace(/[^\p{L}\p{N}\s'’-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (term) query = query.or(["name", "name_ar", "slug"].map((c) => `${c}.ilike."*${term}*"`).join(","));

  const { data, count, error } = await query.range(from, from + ADMIN_PAGE_SIZE - 1).overrideTypes<ListRow[], { merge: false }>();
  if (error) throw new Error(`Could not load products: ${error.message}`);
  return { rows: (data ?? []).map(mapListRow), total: count ?? 0, page };
}

export async function adminListTaxa(kind: "categories" | "collections") {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from(kind)
    .select("*")
    .order("sort_order")
    .order("name")
    .overrideTypes<(CategoryRow | CollectionRow)[], { merge: false }>();
  if (error) throw new Error(`Could not load ${kind}: ${error.message}`);

  // How many products use each one.
  const counts = new Map<string, number>();
  if (kind === "categories") {
    const { data: rows } = await supabase.from("products").select("category_id").limit(5000);
    for (const r of rows ?? []) if (r.category_id) counts.set(r.category_id, (counts.get(r.category_id) ?? 0) + 1);
  } else {
    const { data: rows } = await supabase.from("product_collections").select("collection_id").limit(10000);
    for (const r of rows ?? []) counts.set(r.collection_id, (counts.get(r.collection_id) ?? 0) + 1);
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    nameAr: row.name_ar,
    description: row.description,
    imagePath: row.image_path,
    imageUrl: publicUrl(BUCKETS.brandAssets, row.image_path),
    sortOrder: row.sort_order,
    isActive: row.is_active,
    productCount: counts.get(row.id) ?? 0,
  }));
}
export type AdminTaxon = Awaited<ReturnType<typeof adminListTaxa>>[number];

export async function adminTaxonOptions(): Promise<{ categories: TaxonOption[]; collections: TaxonOption[] }> {
  const { supabase } = await requireAdmin();
  const [categories, collections] = await Promise.all([
    supabase.from("categories").select("id,name").order("sort_order").order("name"),
    supabase.from("collections").select("id,name").order("sort_order").order("name"),
  ]);
  return { categories: categories.data ?? [], collections: collections.data ?? [] };
}

type FullRow = ProductRow & {
  product_variants: ProductVariantRow[];
  product_images: ProductImageRow[];
  product_collections: { collection_id: string }[];
  product_files: ProductFileRow[];
};

/** The product (with everything attached) shaped for the editor, or null if the id does not exist. */
export async function adminGetProductForm(id: string): Promise<ProductFormValues | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("products")
    .select("*,product_variants(*),product_images(*),product_collections(collection_id),product_files(*)")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<FullRow, { merge: false }>();
  if (error) throw new Error(`Could not load the product: ${error.message}`);
  if (!data) return null;

  const variants: FormVariant[] = [...data.product_variants]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((v) => ({
      key: newKey("v"),
      id: v.id,
      sizeLabel: v.size_label,
      material: v.material,
      widthMm: v.width_mm ? String(v.width_mm) : "",
      heightMm: v.height_mm ? String(v.height_mm) : "",
      price: centsToInput(v.price_cents),
      compareAt: v.compare_at_price_cents ? centsToInput(v.compare_at_price_cents) : "",
      sku: v.sku ?? "",
      isActive: v.is_active,
    }));

  const images: FormImage[] = [...data.product_images]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((img) => ({ key: newKey("i"), id: img.id, path: img.path, url: publicUrl(BUCKETS.productImages, img.path) ?? "", alt: img.alt_text ?? "" }));

  const printFiles: PrintFileInfo[] = data.product_files.map((f) => ({
    id: f.id,
    path: f.path,
    originalName: f.original_name,
    mimeType: f.mime_type,
    sizeBytes: f.size_bytes,
  }));

  return {
    id: data.id,
    isNew: false,
    version: data.updated_at,
    slug: data.slug,
    name: data.name,
    nameAr: data.name_ar ?? "",
    tagline: data.tagline ?? "",
    description: data.description ?? "",
    descriptionAr: data.description_ar ?? "",
    productType: data.product_type,
    categoryId: data.category_id ?? "",
    isPublished: data.is_published,
    isFeatured: data.is_featured,
    isCustomTemplate: data.is_custom_template,
    sortOrder: String(data.sort_order),
    seoTitle: data.seo_title ?? "",
    seoDescription: data.seo_description ?? "",
    artworkPath: data.artwork_path,
    artworkUrl: publicUrl(BUCKETS.productImages, data.artwork_path),
    variants,
    images,
    collectionIds: data.product_collections.map((c) => c.collection_id),
    printFiles,
  };
}

export async function adminGetSettings(): Promise<StoreSettingsRow | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("store_settings").select("*").maybeSingle();
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  return data;
}

export interface DashboardData {
  products: { total: number; published: number; drafts: number; featured: number };
  categories: number;
  collections: number;
  settings: StoreSettingsRow | null;
  /** null when the check itself failed */
  signupsOpen: boolean | null;
  recent: AdminProductRow[];
}

async function count(q: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  const { count: n } = await q;
  return n ?? 0;
}

/** Is "anyone can register" switched on for this Supabase project? (public endpoint, publishable key) */
async function signupsOpen(): Promise<boolean | null> {
  try {
    const { url, publishableKey } = getSupabaseEnv();
    const res = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { disable_signup?: boolean };
    return body.disable_signup === false;
  } catch {
    return null;
  }
}

export async function adminDashboard(): Promise<DashboardData> {
  const { supabase } = await requireAdmin();
  const head = { count: "exact", head: true } as const;

  const [total, published, featured, categories, collections, settings, open, recent] = await Promise.all([
    count(supabase.from("products").select("id", head)),
    count(supabase.from("products").select("id", head).eq("is_published", true)),
    count(supabase.from("products").select("id", head).eq("is_featured", true)),
    count(supabase.from("categories").select("id", head)),
    count(supabase.from("collections").select("id", head)),
    supabase.from("store_settings").select("*").maybeSingle(),
    signupsOpen(),
    supabase.from("products").select(LIST_SELECT).order("updated_at", { ascending: false }).limit(5).overrideTypes<ListRow[], { merge: false }>(),
  ]);

  return {
    products: { total, published, drafts: total - published, featured },
    categories,
    collections,
    settings: settings.data,
    signupsOpen: open,
    recent: (recent.data ?? []).map(mapListRow),
  };
}
