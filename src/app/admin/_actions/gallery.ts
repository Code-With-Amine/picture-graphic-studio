"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin/auth";
import { describeDbError, type ActionFailure } from "@/lib/admin/errors";
import { galleryAlt, galleryKindOf, orderGallery, type GalleryKind } from "@/lib/gallery/kinds";
import { galleryProductKind } from "@/lib/admin/gallery";
import { uuidSchema } from "@/lib/print/schema";
import { BUCKETS, publicUrl } from "@/lib/storage";

/**
 * The generated pictures of a product's public gallery. The browser renders them and uploads them to the public
 * `product-images` bucket as the signed-in administrator; these actions then link them to the product (rows of
 * `product_images`, which is what the shop reads) and keep the order right. Every action re-checks that the caller
 * is an administrator and that each path really belongs to this product.
 */

export interface GalleryRow {
  id: string;
  path: string;
  url: string;
  alt: string;
  kind: GalleryKind | null;
  sortOrder: number;
}

export type GalleryResult = { ok: true; rows: GalleryRow[] } | ActionFailure;

const bad = (error: string): ActionFailure => ({ ok: false, error });

async function readRows(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"], productId: string) {
  const { data, error } = await supabase.from("product_images").select("id,path,alt_text,sort_order").eq("product_id", productId).order("sort_order");
  if (error) return { error };
  return {
    rows: (data ?? []).map<GalleryRow>((r) => ({ id: r.id, path: r.path, url: publicUrl(BUCKETS.productImages, r.path) ?? "", alt: r.alt_text ?? "", kind: galleryKindOf(r.path), sortOrder: r.sort_order })),
  };
}

export async function listGallery(productId: string): Promise<GalleryResult> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(productId).success) return bad("That product could not be found.");
  const r = await readRows(supabase, productId);
  if ("error" in r && r.error) return describeDbError(r.error, "the gallery");
  return { ok: true, rows: r.rows ?? [] };
}

/**
 * Links freshly uploaded generated pictures to the product. A picture of a kind that was already there replaces it
 * (the old row and file are removed once the new one is linked, so the shop never shows a gap), and the gallery is
 * put in order: generated pictures first, the administrator's own pictures after them.
 */
export async function saveGalleryImages(productId: string, items: Array<{ kind: GalleryKind; path: string }>): Promise<GalleryResult> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(productId).success) return bad("That product could not be found.");
  if (!Array.isArray(items) || items.length === 0 || items.length > 8) return bad("There are no pictures to save.");
  for (const it of items) {
    if (!it.path.startsWith(`${productId}/gallery/`) || galleryKindOf(it.path) !== it.kind) return bad("A picture path was rejected.");
  }

  const product = await supabase.from("products").select("name,product_type").eq("id", productId).maybeSingle();
  if (product.error) return describeDbError(product.error, "the product");
  if (!product.data) return bad("That product could not be found.");
  const kind = galleryProductKind(product.data.product_type);
  if (!kind) return bad("Only posters and stickers have a generated gallery.");

  const before = await readRows(supabase, productId);
  if ("error" in before && before.error) return describeDbError(before.error, "the gallery");
  const existing = before.rows ?? [];
  const known = new Set(existing.map((r) => r.path));

  // 1. link the new pictures
  const fresh = items.filter((it) => !known.has(it.path));
  if (fresh.length) {
    const { error } = await supabase.from("product_images").insert(fresh.map((it, i) => ({ product_id: productId, path: it.path, alt_text: galleryAlt(product.data!.name, it.kind), sort_order: 1000 + i })));
    if (error) return describeDbError(error, "the gallery");
  }

  // 2. retire the generated pictures these replace
  const incoming = new Set(items.map((i) => i.kind));
  const keep = new Set(items.map((i) => i.path));
  const retired = existing.filter((r) => r.kind && incoming.has(r.kind) && !keep.has(r.path));
  if (retired.length) {
    const { error } = await supabase.from("product_images").delete().in("id", retired.map((r) => r.id));
    if (error) return describeDbError(error, "the gallery");
  }

  // 3. order: generated first, then the administrator's own
  const now = await readRows(supabase, productId);
  if ("error" in now && now.error) return describeDbError(now.error, "the gallery");
  const ordered = orderGallery(kind, (now.rows ?? []).map((r) => ({ ...r, sort_order: r.sortOrder })));
  for (const r of ordered) {
    if (r.sortOrder === r.sort_order) continue;
    const { error } = await supabase.from("product_images").update({ sort_order: r.sort_order }).eq("id", r.id);
    if (error) return describeDbError(error, "the gallery");
  }

  if (retired.length) {
    const { error } = await supabase.storage.from(BUCKETS.productImages).remove(retired.map((r) => r.path));
    if (error) console.error("[admin] could not remove replaced gallery pictures:", error.message);
  }

  updateTag("catalog");
  const final = await readRows(supabase, productId);
  if ("error" in final && final.error) return describeDbError(final.error, "the gallery");
  return { ok: true, rows: final.rows ?? [] };
}

/** Takes every generated picture off the product (the administrator's own pictures stay). */
export async function removeGeneratedGallery(productId: string): Promise<GalleryResult> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(productId).success) return bad("That product could not be found.");
  const before = await readRows(supabase, productId);
  if ("error" in before && before.error) return describeDbError(before.error, "the gallery");
  const generated = (before.rows ?? []).filter((r) => r.kind);
  if (generated.length) {
    const { error } = await supabase.from("product_images").delete().in("id", generated.map((r) => r.id));
    if (error) return describeDbError(error, "the gallery");
    const removed = await supabase.storage.from(BUCKETS.productImages).remove(generated.map((r) => r.path));
    if (removed.error) console.error("[admin] could not remove generated gallery pictures:", removed.error.message);
    updateTag("catalog");
  }
  const after = await readRows(supabase, productId);
  if ("error" in after && after.error) return describeDbError(after.error, "the gallery");
  return { ok: true, rows: after.rows ?? [] };
}
