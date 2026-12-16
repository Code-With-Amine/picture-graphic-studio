"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin/auth";
import { describeDbError, type ActionFailure } from "@/lib/admin/errors";
import { fieldErrors, taxonSchema } from "@/lib/admin/schemas";
import { BUCKETS } from "@/lib/storage";

export type TaxonKind = "categories" | "collections";
export type SaveTaxonResult = { ok: true } | ActionFailure;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isKind = (k: unknown): k is TaxonKind => k === "categories" || k === "collections";

/** Creates or updates a category or collection. */
export async function saveTaxon(kind: TaxonKind, input: unknown): Promise<SaveTaxonResult> {
  const { supabase } = await requireAdmin();
  if (!isKind(kind)) return { ok: false, error: "Unknown list." };

  const parsed = taxonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const row = { ...parsed.data, image_path: parsed.data.image_path ?? null };

  const table = supabase.from(kind);
  const { data: previous } = await table.select("image_path").eq("id", row.id).maybeSingle();
  const { error } = await supabase.from(kind).upsert(row, { onConflict: "id" });
  if (error) return describeDbError(error, kind === "categories" ? "the category" : "the collection");

  if (previous?.image_path && previous.image_path !== row.image_path) {
    await supabase.storage.from(BUCKETS.brandAssets).remove([previous.image_path]);
  }
  updateTag("catalog");
  return { ok: true };
}

export async function deleteTaxon(kind: TaxonKind, id: string): Promise<SaveTaxonResult> {
  const { supabase } = await requireAdmin();
  if (!isKind(kind) || !UUID.test(id)) return { ok: false, error: "Unknown item." };

  const { data: existing } = await supabase.from(kind).select("image_path").eq("id", id).maybeSingle();
  const { error } = await supabase.from(kind).delete().eq("id", id);
  if (error) return describeDbError(error, kind === "categories" ? "the category" : "the collection");

  if (existing?.image_path) await supabase.storage.from(BUCKETS.brandAssets).remove([existing.image_path]);
  updateTag("catalog");
  return { ok: true };
}
