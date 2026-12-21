import type { SupabaseClient } from "@supabase/supabase-js";
import { galleryKindOf, missingGalleryKinds, type GalleryProductKind } from "@/lib/gallery/kinds";
import type { Database } from "@/lib/supabase/database.types";

/** Server-side helpers for the generated product gallery. */

export function galleryProductKind(productType: string | null | undefined): GalleryProductKind | null {
  return productType === "poster" || productType === "sticker" ? productType : null;
}

/**
 * Which generated pictures a product still lacks, in words an administrator can read. An empty string means the
 * gallery is complete (or the product is not a poster or a sticker, which have no generated set).
 */
export async function galleryGap(supabase: SupabaseClient<Database>, productId: string): Promise<string> {
  const product = await supabase.from("products").select("product_type,is_custom_template").eq("id", productId).maybeSingle();
  if (product.error || !product.data) return "";
  const kind = galleryProductKind(product.data.product_type);
  if (!kind || product.data.is_custom_template) return "";
  const images = await supabase.from("product_images").select("path").eq("product_id", productId);
  if (images.error) return "";
  const missing = missingGalleryKinds(kind, (images.data ?? []).map((i) => i.path));
  if (missing.length === 0) return "";
  const have = (images.data ?? []).filter((i) => galleryKindOf(i.path)).length;
  return have === 0
    ? `it has no generated gallery pictures yet (${missing.map((m) => m.label.toLowerCase()).join(", ")})`
    : `its gallery is missing: ${missing.map((m) => m.label.toLowerCase()).join(", ")}`;
}
