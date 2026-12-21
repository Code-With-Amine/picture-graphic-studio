"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin/auth";
import { galleryGap } from "@/lib/admin/gallery";
import { purgeFolder } from "@/lib/admin/production-files";
import { describePrintError, type ActionFailure } from "@/lib/admin/errors";
import { approvalProblems } from "@/lib/print/approval";
import { createPrintJobSchema, jobFileRecordSchema, printSettingsSchema, uuidSchema, versionPatchSchema } from "@/lib/print/schema";
import { safeReference } from "@/lib/print/order";
import { settingsFromRow, settingsToRow } from "@/lib/print/settings";
import type { VersionRow } from "@/lib/print/store";
import { BUCKETS } from "@/lib/storage";
import type { Json, TablesUpdate } from "@/lib/supabase/database.types";
import { z } from "zod";

/**
 * Print production: artwork versions and print jobs. Every action re-checks that the caller is an
 * administrator, validates its input, and lets the database have the last word (RLS, the guard
 * triggers and the approval/job functions).
 */

type Ok<T> = { ok: true } & T;
export type VersionResult = Ok<{ row: VersionRow }> | ActionFailure;

const bad = (error: string): ActionFailure => ({ ok: false, error });

// ---------------------------------------------------------------------------
// Artwork versions
// ---------------------------------------------------------------------------

export async function createArtworkDraft(productId: string, versionId: string): Promise<VersionResult> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(productId).success || !uuidSchema.safeParse(versionId).success) return bad("That product could not be found.");
  const { data, error } = await supabase.from("product_artwork_versions").insert({ id: versionId, product_id: productId }).select().single();
  if (error) return describePrintError(error, "the artwork version");
  return { ok: true, row: data };
}

export async function saveArtworkDraft(versionId: string, patch: unknown): Promise<VersionResult> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(versionId).success) return bad("That artwork version could not be found.");
  const parsed = versionPatchSchema.safeParse(patch);
  if (!parsed.success) return bad(`The artwork details are not valid: ${parsed.error.issues[0]?.path.join(".") || "value"} ${parsed.error.issues[0]?.message ?? ""}`.trim());
  const { data, error } = await supabase
    .from("product_artwork_versions")
    .update(parsed.data as unknown as TablesUpdate<"product_artwork_versions">)
    .eq("id", versionId)
    .eq("status", "draft")
    .select()
    .maybeSingle();
  if (error) return describePrintError(error, "the artwork version");
  if (!data) return bad("This version is no longer a draft, so it cannot be changed. Start a new version instead.");
  return { ok: true, row: data };
}

export async function approveArtworkVersion(versionId: string): Promise<VersionResult> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(versionId).success) return bad("That artwork version could not be found.");
  const { data: current, error: loadError } = await supabase.from("product_artwork_versions").select().eq("id", versionId).maybeSingle();
  if (loadError) return describePrintError(loadError, "the artwork version");
  if (!current) return bad("That artwork version could not be found.");
  const problems = approvalProblems(current);
  if (problems.length) return bad(problems.join(" "));
  const { error } = await supabase.rpc("admin_approve_artwork_version", { p_version_id: versionId });
  if (error) return describePrintError(error, "the artwork version");
  const { data: row, error: reloadError } = await supabase.from("product_artwork_versions").select().eq("id", versionId).single();
  if (reloadError) return describePrintError(reloadError, "the artwork version");
  return { ok: true, row };
}

export async function discardArtworkDraft(versionId: string): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(versionId).success) return bad("That artwork version could not be found.");
  const { data: row, error: loadError } = await supabase.from("product_artwork_versions").select("id, product_id, status").eq("id", versionId).maybeSingle();
  if (loadError) return describePrintError(loadError, "the artwork version");
  if (!row) return { ok: true };
  if (row.status !== "draft") return bad("Only a draft can be discarded. Approved versions are kept as the record of what was printed.");
  const { error } = await supabase.from("product_artwork_versions").delete().eq("id", versionId).eq("status", "draft");
  if (error) return describePrintError(error, "the artwork version");
  await purgeFolder(supabase, `${row.product_id}/${row.id}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Print settings
// ---------------------------------------------------------------------------

export async function savePrintSettings(input: unknown): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  const parsed = printSettingsSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return bad(`Check the print settings: ${issue?.path.join(".") || "value"} ${issue?.message ?? ""}`.trim());
  }
  const { error } = await supabase.from("print_settings").update(settingsToRow(parsed.data) as unknown as TablesUpdate<"print_settings">).eq("id", true);
  if (error) return describePrintError(error, "the print settings");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Print jobs
// ---------------------------------------------------------------------------

export async function createPrintJob(input: unknown): Promise<Ok<{ id: string; unresolved: number }> | ActionFailure> {
  const { supabase } = await requireAdmin();
  const parsed = createPrintJobSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.message ?? "Check the order details.", fieldErrors: issue?.path[0] === "reference" ? { reference: issue.message } : undefined };
  }
  const reference = safeReference(parsed.data.reference);
  const { data: settingsRow, error: settingsError } = await supabase.from("print_settings").select().eq("id", true).maybeSingle();
  if (settingsError) return describePrintError(settingsError, "the print job");
  const settings = settingsFromRow(settingsRow);

  const { data, error } = await supabase.rpc("admin_create_print_job", {
    p: { ...parsed.data, reference, settings } as unknown as Json,
  });
  if (error) return describePrintError(error, "the print job");
  const result = data as { id?: string; unresolved?: number } | null;
  if (!result?.id) return bad("The print job was not created. Please try again.");
  return { ok: true, id: result.id, unresolved: result.unresolved ?? 0 };
}

export async function pinPrintJobLine(lineId: string): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(lineId).success) return bad("That line could not be found.");
  const { error } = await supabase.rpc("admin_pin_print_job_line", { p_line_id: lineId });
  if (error) return describePrintError(error, "the print job line");
  return { ok: true };
}

const lineEditSchema = z.object({
  quantity: z.number().int().min(1).max(10000).optional(),
  width_mm: z.number().min(5).max(5000).nullable().optional(),
  height_mm: z.number().min(5).max(5000).nullable().optional(),
});

/** Fix a quantity or a size on a line (the artwork it is pinned to never changes). */
export async function updatePrintJobLine(lineId: string, edit: unknown): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(lineId).success) return bad("That line could not be found.");
  const parsed = lineEditSchema.safeParse(edit);
  if (!parsed.success) return bad("Check the quantity and the size (5 mm or more).");
  const { data: line, error: loadError } = await supabase.from("print_job_lines").select("id, artwork_version_id, width_mm, height_mm, problem").eq("id", lineId).maybeSingle();
  if (loadError) return describePrintError(loadError, "the print job line");
  if (!line) return bad("That line could not be found.");
  const width = parsed.data.width_mm === undefined ? line.width_mm : parsed.data.width_mm;
  const height = parsed.data.height_mm === undefined ? line.height_mm : parsed.data.height_mm;
  const patch: TablesUpdate<"print_job_lines"> = { ...parsed.data };
  const sizeProblem = "This size has no physical dimensions: set its width and height in mm";
  if (width && height && line.problem === sizeProblem) patch.problem = null;
  if (!(width && height) && !line.problem) patch.problem = sizeProblem;
  const { error } = await supabase.from("print_job_lines").update(patch).eq("id", lineId);
  if (error) return describePrintError(error, "the print job line");
  return { ok: true };
}

export async function deletePrintJobLine(lineId: string): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(lineId).success) return bad("That line could not be found.");
  const { error } = await supabase.from("print_job_lines").delete().eq("id", lineId);
  if (error) return describePrintError(error, "the print job line");
  return { ok: true };
}

/** Records the files the browser has just generated and uploaded for a job (replacing earlier ones of the same name). */
export async function registerJobFiles(jobId: string, files: unknown, complete = false): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(jobId).success) return bad("That print job could not be found.");
  const parsed = z.array(jobFileRecordSchema).min(1).max(60).safeParse(files);
  if (!parsed.success) return bad("The generated files could not be recorded: they did not pass validation.");

  const { data: existing, error: listError } = await supabase.from("print_job_files").select("id, name").eq("job_id", jobId);
  if (listError) return describePrintError(listError, "the print job");
  const incoming = new Set(parsed.data.map((f) => f.name));
  const stale = (existing ?? []).filter((f) => !incoming.has(f.name));
  if (stale.length) {
    await supabase.from("print_job_files").delete().in("id", stale.map((f) => f.id));
    await supabase.storage.from(BUCKETS.printProduction).remove(stale.map((f) => `jobs/${jobId}/${f.name}`));
  }
  const rows = parsed.data.map((f) => ({
    job_id: jobId,
    name: f.name,
    kind: f.kind,
    format: f.format ?? null,
    path: `jobs/${jobId}/${f.name}`,
    mime_type: f.mime_type,
    size_bytes: f.size_bytes,
    sha256: f.sha256,
    pages: f.pages ?? null,
    valid: f.valid,
    validation: (f.validation ?? null) as Json | null,
  }));
  const { error } = await supabase.from("print_job_files").upsert(rows, { onConflict: "job_id,name" });
  if (error) return describePrintError(error, "the print files");
  // "Ready" means every file passed its checks AND every line of the order made it into them: a job with an
  // unresolved or unprocessable line stays a draft, however clean its PDFs are.
  const open = await supabase.from("print_job_lines").select("id", { count: "exact", head: true }).eq("job_id", jobId).not("problem", "is", null);
  if (open.error) return describePrintError(open.error, "the print job");
  const ready = parsed.data.every((f) => f.valid) && complete === true && !open.count;
  await supabase.from("print_jobs").update({ status: ready ? "ready" : "draft" }).eq("id", jobId).in("status", ["draft", "ready"]);
  return { ok: true };
}

export async function setPrintJobStatus(jobId: string, status: string): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  const parsed = z.object({ id: uuidSchema, status: z.enum(["draft", "ready", "printed", "cancelled"]) }).safeParse({ id: jobId, status });
  if (!parsed.success) return bad("That status is not valid.");
  const { error } = await supabase.from("print_jobs").update({ status: parsed.data.status }).eq("id", parsed.data.id);
  if (error) return describePrintError(error, "the print job");
  return { ok: true };
}

export async function deletePrintJob(jobId: string): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(jobId).success) return bad("That print job could not be found.");
  const { error } = await supabase.from("print_jobs").delete().eq("id", jobId);
  if (error) return describePrintError(error, "the print job");
  await purgeFolder(supabase, `jobs/${jobId}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Publishing, from the production page
// ---------------------------------------------------------------------------

/**
 * Publishes or unpublishes a product from the production page. A shop product needs an approved print
 * artwork version first, so nothing is sold with artwork that has not been prepared for print; templates
 * (which are never listed in the shop) are exempt.
 */
export async function publishProduct(productId: string, publish: boolean, options?: { allowIncompleteGallery?: boolean }): Promise<Ok<object> | ActionFailure> {
  const { supabase } = await requireAdmin();
  if (!uuidSchema.safeParse(productId).success) return bad("That product could not be found.");
  if (publish) {
    const { data: product, error } = await supabase.from("products").select("is_custom_template").eq("id", productId).maybeSingle();
    if (error || !product) return bad("That product could not be found.");
    const sizes = await supabase.from("product_variants").select("id", { count: "exact", head: true }).eq("product_id", productId).eq("is_active", true);
    if (sizes.error) return bad(`Could not check the product: ${sizes.error.message}`);
    if (!sizes.count) return bad("Add at least one active size before publishing this product.");
    if (!product.is_custom_template) {
      const approved = await supabase.from("product_artwork_versions").select("id", { count: "exact", head: true }).eq("product_id", productId).eq("status", "approved");
      if (approved.error) return describePrintError(approved.error, "the artwork versions");
      if (!approved.count) return bad("Approve the print artwork first: a product is not published until its production files are ready.");
      // never silently: a poster or sticker goes live with its full set of pictures, or the administrator says it should not
      if (!options?.allowIncompleteGallery) {
        const gap = await galleryGap(supabase, productId);
        if (gap) return bad(`The gallery is not complete: ${gap}. Generate and save the gallery, or confirm that you want to publish without it.`);
      }
    }
  }
  const { error } = await supabase.from("products").update({ is_published: publish }).eq("id", productId);
  if (error) return bad(`Could not update the product: ${error.message}`);
  updateTag("catalog");
  return { ok: true };
}
