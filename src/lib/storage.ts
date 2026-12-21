import { getSupabaseEnv } from "@/lib/env";

/** The Supabase Storage buckets created by the migrations. */
export const BUCKETS = {
  /** Public. Gallery + preview artwork, web-sized. */
  productImages: "product-images",
  /** PRIVATE. Original print files; administrators only. */
  productDesigns: "product-designs",
  /** Public. Logo, hero image, category/collection covers. */
  brandAssets: "brand-assets",
  /** Public but unlistable. Optional customer mockups under random UUID folders. */
  customerPreviews: "customer-previews",
  /** PRIVATE. Prepared artwork, vectors, cut paths, mockups and generated print files; administrators only. */
  printProduction: "print-production",
} as const;

export type BucketId = (typeof BUCKETS)[keyof typeof BUCKETS];

/**
 * Public URL of an object in a PUBLIC bucket. Pure string building, so it works
 * on the server, in cached functions and in the browser.
 */
export function publicUrl(bucket: BucketId, path: string | null | undefined): string | null {
  if (!path) return null;
  const { url } = getSupabaseEnv();
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${url.replace(/\/+$/, "")}/storage/v1/object/public/${bucket}/${encoded}`;
}

/** Makes a user-supplied file name safe to use as the last segment of a path. */
export function safeFileName(name: string, fallback = "file"): string {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 48);
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  const stem = base || fallback;
  return ext ? `${stem}.${ext}` : stem;
}
