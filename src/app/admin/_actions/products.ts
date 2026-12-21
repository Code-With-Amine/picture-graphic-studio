"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { galleryGap } from "@/lib/admin/gallery";
import { purgeProductProduction } from "@/lib/admin/production-files";
import { describeDbError, type ActionFailure } from "@/lib/admin/errors";
import { fieldErrors, productSchema } from "@/lib/admin/schemas";
import { BUCKETS } from "@/lib/storage";
import type { Json } from "@/lib/supabase/database.types";

export type SaveProductResult = { ok: true; id: string } | ActionFailure;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Creates or updates a product, its sizes, its photos and its collections in one
 * database transaction (admin_upsert_product), then removes the files the
 * product no longer uses.
 */
export async function saveProduct(input: unknown): Promise<SaveProductResult> {
  const { supabase } = await requireAdmin();

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  }

  const { data, error } = await supabase.rpc("admin_upsert_product", { p: parsed.data as unknown as Json });
  if (error) return describeDbError(error, "the product");

  const result = data as { id: string; removed_image_paths?: string[] } | null;
  if (!result?.id) return { ok: false, error: "The product was not saved. Please try again." };

  if (result.removed_image_paths?.length) {
    const { error: removeError } = await supabase.storage.from(BUCKETS.productImages).remove(result.removed_image_paths);
    if (removeError) console.error("[admin] could not purge old product images:", removeError.message);
  }

  updateTag("catalog");
  return { ok: true, id: result.id };
}

function back(notice: string): never {
  redirect(`/admin/products?notice=${encodeURIComponent(notice)}`);
}

/** Permanently deletes a product and all of its files. The form asks for confirmation first. */
export async function deleteProduct(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) back("That product could not be found.");

  const { data, error } = await supabase.rpc("admin_delete_product", { p_id: id });
  if (error) {
    // Print jobs keep the exact artwork version they were made with, so a product they use stays.
    if (error.code === "23503") back("This product's approved artwork is used by print jobs, so it cannot be deleted. Unpublish it instead.");
    back(`Could not delete the product: ${error.message}`);
  }

  const paths = data as { image_paths?: string[]; design_paths?: string[] } | null;
  if (paths?.image_paths?.length) await supabase.storage.from(BUCKETS.productImages).remove(paths.image_paths);
  if (paths?.design_paths?.length) await supabase.storage.from(BUCKETS.productDesigns).remove(paths.design_paths);
  await purgeProductProduction(supabase, id);

  updateTag("catalog");
  back("Product deleted.");
}

/** Publish / unpublish from the list. Publishing needs at least one active size. */
export async function setPublished(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const publish = formData.get("publish") === "true";
  if (!UUID.test(id)) back("That product could not be found.");

  if (publish) {
    const { count, error } = await supabase
      .from("product_variants")
      .select("id", { count: "exact", head: true })
      .eq("product_id", id)
      .eq("is_active", true);
    if (error) back(`Could not check the product: ${error.message}`);
    if (!count) back("Add at least one active size before publishing this product.");
  }

  const { error } = await supabase.from("products").update({ is_published: publish }).eq("id", id);
  if (error) back(`Could not update the product: ${error.message}`);

  updateTag("catalog");
  // Publishing from the list stays possible, but never silently: say when the print artwork is not ready.
  let note = "";
  if (publish) {
    const approved = await supabase.from("product_artwork_versions").select("id", { count: "exact", head: true }).eq("product_id", id).eq("status", "approved");
    if (!approved.error && !approved.count) note = " Heads up: it has no approved print artwork yet, so orders for it cannot be turned into print files until you prepare and approve it.";
    const gap = await galleryGap(supabase, id);
    if (gap) note += ` Heads up: ${gap}, so visitors only see the pictures you uploaded.`;
  }
  back(publish ? `Product published.${note}` : "Product moved back to drafts.");
}

export async function setFeatured(formData: FormData): Promise<void> {
  const { supabase } = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) back("That product could not be found.");

  const { error } = await supabase.from("products").update({ is_featured: formData.get("feature") === "true" }).eq("id", id);
  if (error) back(`Could not update the product: ${error.message}`);

  updateTag("catalog");
  back(formData.get("feature") === "true" ? "Product is now featured on the home page." : "Product is no longer featured.");
}

export interface PrintFileInput {
  path: string;
  originalName: string;
  mimeType: string | null;
  sizeBytes: number;
}

/** Registers original print files that the browser already uploaded to the private bucket. */
export async function attachPrintFiles(productId: string, files: PrintFileInput[]): Promise<{ ok: true } | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!UUID.test(productId)) return { ok: false, error: "Unknown product." };

  const rows = files.slice(0, 20).map((f) => ({
    product_id: productId,
    path: f.path,
    original_name: f.originalName.slice(0, 200),
    mime_type: f.mimeType?.slice(0, 120) ?? null,
    size_bytes: Number.isFinite(f.sizeBytes) ? Math.max(0, Math.floor(f.sizeBytes)) : null,
  }));
  // A print file must live in the product's own folder of the private bucket.
  if (rows.some((r) => !r.path.startsWith(`${productId}/`) || r.path.includes(".."))) {
    return { ok: false, error: "A file path was rejected." };
  }
  if (rows.length === 0) return { ok: true };

  const { error } = await supabase.from("product_files").insert(rows);
  if (error) return describeDbError(error, "the print files");
  return { ok: true };
}

export async function removePrintFile(fileId: string): Promise<{ ok: true } | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!UUID.test(fileId)) return { ok: false, error: "Unknown file." };

  const { data: file, error: readError } = await supabase.from("product_files").select("id,path").eq("id", fileId).maybeSingle();
  if (readError) return describeDbError(readError, "the file");
  if (!file) return { ok: true };

  const { error: storageError } = await supabase.storage.from(BUCKETS.productDesigns).remove([file.path]);
  if (storageError) console.error("[admin] could not remove print file from storage:", storageError.message);

  const { error } = await supabase.from("product_files").delete().eq("id", fileId);
  if (error) return describeDbError(error, "the file");
  return { ok: true };
}
