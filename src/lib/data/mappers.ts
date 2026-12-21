import { isGeneratedPath } from "@/lib/gallery/kinds";
import { BUCKETS, publicUrl } from "@/lib/storage";
import type { CategoryRow, CollectionRow, ProductImageRow, ProductRow, ProductVariantRow, StoreSettingsRow } from "@/lib/supabase/rows";
import type { ProductCardData, ProductDetailData, ProductImage, ProductVariant, StoreSettings, Taxon } from "./types";

const NEW_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export const STORE_DEFAULTS: StoreSettings = {
  storeName: "StreamSphere",
  tagline: "Art that feels like you.",
  whatsappNumber: null,
  whatsappGreeting: "Hello StreamSphere! I would like to order:",
  logoUrl: null,
  heroImageUrl: null,
  heroEyebrow: null,
  heroTitle: null,
  heroSubtitle: null,
  announcement: null,
  deliveryNote: null,
  contactEmail: null,
  instagramUrl: null,
  tiktokUrl: null,
  facebookUrl: null,
};

export function mapSettings(row: StoreSettingsRow): StoreSettings {
  return {
    storeName: row.store_name || STORE_DEFAULTS.storeName,
    tagline: row.tagline || STORE_DEFAULTS.tagline,
    whatsappNumber: row.whatsapp_number,
    whatsappGreeting: row.whatsapp_greeting || STORE_DEFAULTS.whatsappGreeting,
    logoUrl: publicUrl(BUCKETS.brandAssets, row.logo_path),
    heroImageUrl: publicUrl(BUCKETS.brandAssets, row.hero_image_path),
    heroEyebrow: row.hero_eyebrow,
    heroTitle: row.hero_title,
    heroSubtitle: row.hero_subtitle,
    announcement: row.announcement,
    deliveryNote: row.delivery_note,
    contactEmail: row.contact_email,
    instagramUrl: row.instagram_url,
    tiktokUrl: row.tiktok_url,
    facebookUrl: row.facebook_url,
  };
}

export function mapTaxon(row: CategoryRow | CollectionRow, productCount = 0): Taxon {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    nameAr: row.name_ar,
    description: row.description,
    imageUrl: publicUrl(BUCKETS.brandAssets, row.image_path),
    productCount,
  };
}

/** Columns the product card needs (kept in one place so the query and the mapper agree). */
export const CARD_SELECT =
  "id,slug,name,name_ar,tagline,product_type,category_id,is_featured,published_at,price_from_cents,sort_order," +
  "product_images(id,path,alt_text,sort_order)," +
  "product_variants(price_cents,compare_at_price_cents,sort_order)," +
  "categories(slug,name)";

export type CardRow = Pick<
  ProductRow,
  | "id"
  | "slug"
  | "name"
  | "name_ar"
  | "tagline"
  | "product_type"
  | "category_id"
  | "is_featured"
  | "published_at"
  | "price_from_cents"
  | "sort_order"
> & {
  product_images: Pick<ProductImageRow, "id" | "path" | "alt_text" | "sort_order">[];
  product_variants: Pick<ProductVariantRow, "price_cents" | "compare_at_price_cents" | "sort_order">[];
  categories: { slug: string; name: string } | null;
};

const byOrder = <T extends { sort_order: number }>(a: T, b: T) => a.sort_order - b.sort_order;

export function mapCard(row: CardRow, now: number): ProductCardData {
  const images = [...(row.product_images ?? [])].sort(byOrder);
  const variants = [...(row.product_variants ?? [])].sort((a, b) => a.price_cents - b.price_cents || a.sort_order - b.sort_order);
  const cheapest = variants[0];
  const published = row.published_at ? Date.parse(row.published_at) : NaN;

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    nameAr: row.name_ar,
    tagline: row.tagline,
    productType: row.product_type,
    priceFromCents: cheapest ? cheapest.price_cents : 0,
    compareAtFromCents:
      cheapest?.compare_at_price_cents && cheapest.compare_at_price_cents > cheapest.price_cents
        ? cheapest.compare_at_price_cents
        : null,
    variantCount: variants.length,
    isFeatured: row.is_featured,
    isNew: Number.isFinite(published) && now - published < NEW_WINDOW_MS,
    imageUrl: publicUrl(BUCKETS.productImages, images[0]?.path),
    imageAlt: images[0]?.alt_text || row.name,
    hoverImageUrl: publicUrl(BUCKETS.productImages, images[1]?.path),
    categoryName: row.categories?.name ?? null,
  };
}

export const DETAIL_SELECT =
  "id,slug,name,name_ar,tagline,description,description_ar,product_type,category_id,is_featured,is_published,published_at," +
  "price_from_cents,sort_order,seo_title,seo_description,updated_at," +
  "product_images(id,path,alt_text,sort_order)," +
  "product_variants(id,size_label,material,width_mm,height_mm,price_cents,compare_at_price_cents,sku,sort_order)," +
  "categories(id,slug,name)," +
  "product_collections(collections(slug,name))";

export type DetailRow = CardRow &
  Pick<ProductRow, "description" | "description_ar" | "seo_title" | "seo_description" | "updated_at"> & {
    product_variants: Pick<
      ProductVariantRow,
      "id" | "size_label" | "material" | "width_mm" | "height_mm" | "price_cents" | "compare_at_price_cents" | "sku" | "sort_order"
    >[];
    categories: { id: string; slug: string; name: string } | null;
    product_collections: { collections: { slug: string; name: string } | null }[];
  };

export function mapDetail(row: DetailRow, now: number): ProductDetailData {
  const card = mapCard(row, now);
  const images: ProductImage[] = [...(row.product_images ?? [])].sort(byOrder).flatMap((img) => {
    const url = publicUrl(BUCKETS.productImages, img.path);
    return url ? [{ id: img.id, url, alt: img.alt_text || row.name, generated: isGeneratedPath(img.path) }] : [];
  });
  const variants: ProductVariant[] = [...(row.product_variants ?? [])].sort(byOrder).map((v) => ({
    id: v.id,
    sizeLabel: v.size_label,
    material: v.material,
    widthMm: v.width_mm,
    heightMm: v.height_mm,
    priceCents: v.price_cents,
    compareAtPriceCents: v.compare_at_price_cents,
    sku: v.sku,
  }));
  return {
    ...card,
    description: row.description,
    descriptionAr: row.description_ar,
    categoryId: row.category_id,
    category: row.categories,
    collections: (row.product_collections ?? []).flatMap((pc) => (pc.collections ? [pc.collections] : [])),
    images,
    variants,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    updatedAt: row.updated_at,
  };
}
