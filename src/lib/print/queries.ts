import "server-only";
import { requireAdmin } from "@/lib/admin/auth";
import { isMissingPrintTables, PRINT_MIGRATION_NOTICE } from "@/lib/admin/errors";
import type { Tables } from "@/lib/supabase/database.types";
import { settingsFromRow } from "./settings";
import type { PrintSettings } from "./types";
import type { VersionRow } from "./store";

/**
 * Administrator reads for print production. Until the migration has been applied the tables do not
 * exist; every reader then answers `{ available: false }` with an explanation instead of failing,
 * so the rest of the admin keeps working.
 */

export type Availability<T> = ({ available: true } & T) | { available: false; reason: string };

const asKind = (v: string): "poster" | "sticker" => (v === "poster" ? "poster" : "sticker");

const unavailable = (reason = PRINT_MIGRATION_NOTICE): { available: false; reason: string } => ({ available: false, reason });

export interface ProductionVariant {
  id: string;
  sizeLabel: string;
  material: string;
  widthMm: number | null;
  heightMm: number | null;
  isActive: boolean;
}

export interface ProductionProduct {
  id: string;
  name: string;
  slug: string;
  productType: "poster" | "sticker";
  isPublished: boolean;
  isCustomTemplate: boolean;
  variants: ProductionVariant[];
  files: Array<{ id: string; path: string; originalName: string | null; mimeType: string | null; sizeBytes: number | null }>;
}

export async function getProductionPage(productId: string): Promise<Availability<{ product: ProductionProduct; versions: VersionRow[]; settings: PrintSettings }> | { available: true; notFound: true }> {
  const { supabase } = await requireAdmin();
  const { data: product, error } = await supabase
    .from("products")
    .select("id, name, slug, product_type, is_published, is_custom_template, product_variants(id, size_label, material, width_mm, height_mm, is_active, sort_order), product_files(id, path, original_name, mime_type, size_bytes)")
    .eq("id", productId)
    .maybeSingle();
  if (error) return unavailable(`Could not load the product: ${error.message}`);
  if (!product) return { available: true, notFound: true };

  const [versions, settings] = await Promise.all([
    supabase.from("product_artwork_versions").select("*").eq("product_id", productId).order("version", { ascending: false }),
    supabase.from("print_settings").select("*").eq("id", true).maybeSingle(),
  ]);
  if (versions.error) return isMissingPrintTables(versions.error) ? unavailable() : unavailable(`Could not load the artwork versions: ${versions.error.message}`);

  return {
    available: true,
    product: {
      id: product.id,
      name: product.name,
      slug: product.slug,
      productType: asKind(product.product_type),
      isPublished: product.is_published,
      isCustomTemplate: product.is_custom_template,
      variants: [...product.product_variants]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((v) => ({ id: v.id, sizeLabel: v.size_label, material: v.material, widthMm: v.width_mm, heightMm: v.height_mm, isActive: v.is_active })),
      files: product.product_files.map((f) => ({ id: f.id, path: f.path, originalName: f.original_name, mimeType: f.mime_type, sizeBytes: f.size_bytes })),
    },
    versions: versions.data,
    settings: settingsFromRow(settings.data),
  };
}

/** What the product page needs to show a "Print production" card. */
export async function getProductionSummary(productId: string): Promise<Availability<{ approved: Pick<VersionRow, "id" | "version" | "approved_at" | "print_mode"> | null; drafts: number }>> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("product_artwork_versions").select("id, version, status, approved_at, print_mode").eq("product_id", productId);
  if (error) return isMissingPrintTables(error) ? unavailable() : unavailable(error.message);
  const approved = data.find((v) => v.status === "approved");
  return { available: true, approved: approved ? { id: approved.id, version: approved.version, approved_at: approved.approved_at, print_mode: approved.print_mode } : null, drafts: data.filter((v) => v.status === "draft").length };
}

export interface PrintJobListItem {
  id: string;
  reference: string;
  status: string;
  sheetChoice: string;
  createdAt: string;
  lines: number;
  copies: number;
  unresolved: number;
  files: number;
  filesValid: boolean;
}

export async function listPrintJobs(): Promise<Availability<{ jobs: PrintJobListItem[] }>> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .select("id, reference, status, sheet_choice, created_at, print_job_lines(quantity, problem), print_job_files(valid)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return isMissingPrintTables(error) ? unavailable() : unavailable(error.message);
  return {
    available: true,
    jobs: data.map((j) => ({
      id: j.id,
      reference: j.reference,
      status: j.status,
      sheetChoice: j.sheet_choice,
      createdAt: j.created_at,
      lines: j.print_job_lines.length,
      copies: j.print_job_lines.reduce((n, l) => n + l.quantity, 0),
      unresolved: j.print_job_lines.filter((l) => l.problem).length,
      files: j.print_job_files.length,
      filesValid: j.print_job_files.length > 0 && j.print_job_files.every((f) => f.valid),
    })),
  };
}

export type JobLine = Tables<"print_job_lines"> & {
  version: Pick<VersionRow, "id" | "version" | "kind" | "status" | "product_id" | "prepared_path" | "prepared_sha256" | "prepared_width_px" | "prepared_height_px" | "vector_path" | "print_mode" | "width_mm" | "height_mm" | "config" | "outline_algorithm" | "outline_fingerprint"> | null;
};

export async function getPrintJob(id: string): Promise<Availability<{ job: Tables<"print_jobs">; lines: JobLine[]; files: Tables<"print_job_files">[]; settings: PrintSettings; notFound?: false }> | { available: true; notFound: true }> {
  const { supabase } = await requireAdmin();
  const { data: job, error } = await supabase.from("print_jobs").select("*").eq("id", id).maybeSingle();
  if (error) return isMissingPrintTables(error) ? unavailable() : unavailable(error.message);
  if (!job) return { available: true, notFound: true };
  const [lines, files, settings] = await Promise.all([
    supabase
      .from("print_job_lines")
      .select("*, version:product_artwork_versions(id, version, kind, status, product_id, prepared_path, prepared_sha256, prepared_width_px, prepared_height_px, vector_path, print_mode, width_mm, height_mm, config, outline_algorithm, outline_fingerprint)")
      .eq("job_id", id)
      .order("line_no"),
    supabase.from("print_job_files").select("*").eq("job_id", id).order("name"),
    supabase.from("print_settings").select("*").eq("id", true).maybeSingle(),
  ]);
  if (lines.error) return unavailable(lines.error.message);
  // The job keeps the settings it was planned with; the store-wide row is only the fallback.
  const snapshot = job.settings as Partial<PrintSettings> | null;
  const base = settingsFromRow(settings.data);
  const merged: PrintSettings = snapshot && Object.keys(snapshot).length ? { ...base, ...snapshot, cutline: { ...base.cutline, ...(snapshot.cutline ?? {}) } } : base;
  return { available: true, job, lines: lines.data as unknown as JobLine[], files: files.data ?? [], settings: merged };
}

export interface JobProductOption {
  id: string;
  name: string;
  productType: "poster" | "sticker";
  approvedVersion: number | null;
  variants: ProductionVariant[];
}

/** Everything the "new print job" form needs to pick products and sizes. */
export async function listJobProducts(): Promise<Availability<{ products: JobProductOption[] }>> {
  const { supabase } = await requireAdmin();
  const [products, approved] = await Promise.all([
    supabase.from("products").select("id, name, product_type, product_variants(id, size_label, material, width_mm, height_mm, is_active, sort_order)").order("name").limit(500),
    supabase.from("product_artwork_versions").select("product_id, version").eq("status", "approved"),
  ]);
  if (products.error) return unavailable(products.error.message);
  if (approved.error) return isMissingPrintTables(approved.error) ? unavailable() : unavailable(approved.error.message);
  const byProduct = new Map(approved.data.map((a) => [a.product_id, a.version]));
  return {
    available: true,
    products: products.data.map((p) => ({
      id: p.id,
      name: p.name,
      productType: asKind(p.product_type),
      approvedVersion: byProduct.get(p.id) ?? null,
      variants: [...p.product_variants]
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((v) => ({ id: v.id, sizeLabel: v.size_label, material: v.material, widthMm: v.width_mm, heightMm: v.height_mm, isActive: v.is_active })),
    })),
  };
}

export async function getPrintSettingsRow(): Promise<Availability<{ settings: PrintSettings }>> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("print_settings").select("*").eq("id", true).maybeSingle();
  if (error) return isMissingPrintTables(error) ? unavailable() : unavailable(error.message);
  return { available: true, settings: settingsFromRow(data) };
}
