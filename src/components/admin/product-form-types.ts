import type { ProductType } from "@/lib/data/types";

/** Serializable shapes shared by the product pages (server) and the product form (client). */

export interface FormVariant {
  /** Stable React key; also identifies unsaved rows. */
  key: string;
  /** Present for rows that already exist in the database. */
  id?: string;
  sizeLabel: string;
  material: string;
  widthMm: string;
  heightMm: string;
  /** What the owner types, in MAD ("120", "120.50"). */
  price: string;
  compareAt: string;
  sku: string;
  isActive: boolean;
}

export interface FormImage {
  key: string;
  id?: string;
  /** Storage path for saved photos; unset until a new photo is uploaded on save. */
  path?: string;
  /** Public URL, or a blob: URL for photos not uploaded yet. */
  url: string;
  alt: string;
}

export interface PrintFileInfo {
  id: string;
  path: string;
  originalName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
}

export interface ProductFormValues {
  /** Empty for a new product until it is saved (the browser then generates the id). */
  id: string;
  isNew: boolean;
  /** Changes every time the product is saved; used to reset the form with fresh data. */
  version: string;
  slug: string;
  name: string;
  nameAr: string;
  tagline: string;
  description: string;
  descriptionAr: string;
  productType: ProductType;
  categoryId: string;
  isPublished: boolean;
  isFeatured: boolean;
  isCustomTemplate: boolean;
  sortOrder: string;
  seoTitle: string;
  seoDescription: string;
  artworkPath: string | null;
  artworkUrl: string | null;
  variants: FormVariant[];
  images: FormImage[];
  collectionIds: string[];
  printFiles: PrintFileInfo[];
}

export interface TaxonOption {
  id: string;
  name: string;
}

/** Suggestions for the size/material boxes. They are only suggestions: the owner types what the shop really sells. */
export const SIZE_PRESETS: Record<ProductType, { size: string; widthMm: number; heightMm: number }[]> = {
  poster: [
    { size: "A5", widthMm: 148, heightMm: 210 },
    { size: "A4", widthMm: 210, heightMm: 297 },
    { size: "A3", widthMm: 297, heightMm: 420 },
    { size: "A2", widthMm: 420, heightMm: 594 },
    { size: "A1", widthMm: 594, heightMm: 841 },
    { size: "30 × 40 cm", widthMm: 300, heightMm: 400 },
    { size: "50 × 70 cm", widthMm: 500, heightMm: 700 },
  ],
  sticker: [
    { size: "5 cm", widthMm: 50, heightMm: 50 },
    { size: "8 cm", widthMm: 80, heightMm: 80 },
    { size: "10 cm", widthMm: 100, heightMm: 100 },
    { size: "15 cm", widthMm: 150, heightMm: 150 },
  ],
};

export const MATERIAL_PRESETS: Record<ProductType, string[]> = {
  poster: ["Matte paper 250 g", "Glossy paper 250 g", "Satin photo paper", "Canvas"],
  sticker: ["Vinyl", "Matte vinyl", "Holographic vinyl", "Clear vinyl", "Kiss-cut sheet"],
};

let counter = 0;
export function newKey(prefix = "k"): string {
  counter += 1;
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : String(Date.now());
  return `${prefix}-${rand}-${counter}`;
}

export function blankVariant(): FormVariant {
  return { key: newKey("v"), sizeLabel: "", material: "", widthMm: "", heightMm: "", price: "", compareAt: "", sku: "", isActive: true };
}
