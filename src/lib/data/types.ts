/**
 * View models used by the storefront. The database rows are mapped into these
 * once (src/lib/data/mappers.ts), so components never see storage paths, nulls
 * that mean "default", or centimes-vs-dirhams mix-ups.
 */

export type ProductType = "poster" | "sticker";

export interface StoreSettings {
  storeName: string;
  tagline: string;
  /** Digits only (international format, no "+"), or null until the owner sets it. */
  whatsappNumber: string | null;
  whatsappGreeting: string;
  logoUrl: string | null;
  heroImageUrl: string | null;
  heroEyebrow: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  announcement: string | null;
  deliveryNote: string | null;
  contactEmail: string | null;
  instagramUrl: string | null;
  tiktokUrl: string | null;
  facebookUrl: string | null;
}

export interface ProductImage {
  id: string;
  url: string;
  alt: string;
  /** A picture the studio generated (4:5, made to fill the frame) rather than one that was uploaded as it is. */
  generated: boolean;
}

export interface ProductVariant {
  id: string;
  sizeLabel: string;
  material: string;
  widthMm: number | null;
  heightMm: number | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  sku: string | null;
}

export interface ProductCardData {
  id: string;
  slug: string;
  name: string;
  nameAr: string | null;
  tagline: string | null;
  productType: ProductType;
  /** Lowest active variant price. 0 when the product has no active variant. */
  priceFromCents: number;
  /** Original price of that cheapest variant, when it is on sale. */
  compareAtFromCents: number | null;
  variantCount: number;
  isFeatured: boolean;
  isNew: boolean;
  imageUrl: string | null;
  imageAlt: string;
  hoverImageUrl: string | null;
  categoryName: string | null;
}

export interface ProductDetailData extends ProductCardData {
  description: string | null;
  descriptionAr: string | null;
  categoryId: string | null;
  category: { id: string; slug: string; name: string } | null;
  collections: { slug: string; name: string }[];
  images: ProductImage[];
  variants: ProductVariant[];
  seoTitle: string | null;
  seoDescription: string | null;
  updatedAt: string;
}

export interface Taxon {
  id: string;
  slug: string;
  name: string;
  nameAr: string | null;
  description: string | null;
  imageUrl: string | null;
  productCount: number;
}

export type ProductSort = "featured" | "newest" | "price-asc" | "price-desc" | "name";

export const PRODUCT_SORTS: { id: ProductSort; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "newest", label: "Newest" },
  { id: "price-asc", label: "Price: low to high" },
  { id: "price-desc", label: "Price: high to low" },
  { id: "name", label: "Name A–Z" },
];

export interface ProductFilters {
  type?: ProductType;
  /** Category slug. */
  category?: string;
  /** Collection slug. */
  collection?: string;
  q?: string;
  sort?: ProductSort;
  featuredOnly?: boolean;
  /** Centimes. */
  minPriceCents?: number;
  maxPriceCents?: number;
  page?: number;
  pageSize?: number;
}

export interface ProductPage {
  items: ProductCardData[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
}

export const DEFAULT_PAGE_SIZE = 12;

/** One orderable size of a product, as the "Try it in your space" studio needs it. */
export interface PreviewVariant {
  id: string;
  sizeLabel: string;
  material: string;
  widthMm: number | null;
  heightMm: number | null;
  priceCents: number;
}

/** A published product that can be dropped onto a customer's photo. */
export interface PreviewProduct {
  id: string;
  slug: string;
  name: string;
  productType: ProductType;
  /** The flat artwork to composite (the dedicated artwork file, else the first photo). */
  artworkUrl: string;
  /** Small picture for the picker. */
  imageUrl: string;
  variants: PreviewVariant[];
}

/** The product whose sizes and prices personalised prints use ("Create your own artwork"). */
export interface CustomTemplate {
  productId: string;
  slug: string;
  name: string;
  productType: ProductType;
  variants: PreviewVariant[];
}
