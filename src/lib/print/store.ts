/**
 * Where a product's artwork versions and their files live. The production studio talks to this
 * interface only, so the same screens run against Supabase (server actions + Storage) in the admin
 * and against memory in a local test page.
 */
import type { Tables } from "@/lib/supabase/database.types";
import { approvalProblems } from "./approval";
import type { VersionPatch } from "./schema";

export type VersionRow = Tables<"product_artwork_versions">;
export type ProductKind = "sticker" | "poster";

export interface ProductionStore {
  readonly productId: string;
  createDraft(versionId: string): Promise<VersionRow>;
  saveDraft(versionId: string, patch: VersionPatch): Promise<VersionRow>;
  approve(versionId: string): Promise<VersionRow>;
  discard(versionId: string): Promise<void>;
  /** Stores a file at `<product id>/<version id>/<name>`; replacing a file of the same path is allowed. */
  putFile(path: string, blob: Blob, contentType: string): Promise<void>;
  readFile(path: string): Promise<Blob>;
}

export const versionFolder = (productId: string, versionId: string) => `${productId}/${versionId}`;
export const versionFile = (productId: string, versionId: string, name: string) => `${productId}/${versionId}/${name}`;

/** A version row with every column present, for tests and the in-memory store. */
export function blankVersion(productId: string, id: string, version: number, kind: ProductKind): VersionRow {
  const now = new Date().toISOString();
  return {
    id,
    product_id: productId,
    version,
    kind,
    status: "draft",
    processing: "uploaded",
    processing_error: null,
    source_kind: null,
    original_path: null,
    original_name: null,
    original_mime: null,
    original_bytes: null,
    original_sha256: null,
    original_width_px: null,
    original_height_px: null,
    has_alpha: null,
    prepared_path: null,
    prepared_sha256: null,
    prepared_width_px: null,
    prepared_height_px: null,
    vector_path: null,
    vector_sha256: null,
    vector_settings: null,
    vector_stats: null,
    print_mode: null,
    print_mode_reason: null,
    cutline_path: null,
    outline_algorithm: null,
    outline_fingerprint: null,
    width_mm: null,
    height_mm: null,
    config: {},
    mockups: [],
    review_note: null,
    created_by: null,
    approved_by: null,
    approved_at: null,
    created_at: now,
    updated_at: now,
  };
}

/** The same rules as the database, applied in memory. Used by the local test page and by tests. */
export function createMemoryStore(productId: string, kind: ProductKind, seed: VersionRow[] = []): ProductionStore & { rows(): VersionRow[]; files(): Map<string, Blob> } {
  const rows = new Map<string, VersionRow>(seed.map((r) => [r.id, r]));
  const blobs = new Map<string, Blob>();
  const get = (id: string) => {
    const r = rows.get(id);
    if (!r) throw new Error("Artwork version not found");
    return r;
  };
  return {
    productId,
    rows: () => [...rows.values()].sort((a, b) => b.version - a.version),
    files: () => blobs,
    async createDraft(id) {
      const next = Math.max(0, ...[...rows.values()].map((r) => r.version)) + 1;
      const row = blankVersion(productId, id, next, kind);
      rows.set(id, row);
      return structuredClone(row);
    },
    async saveDraft(id, patch) {
      const row = get(id);
      if (row.status !== "draft") throw new Error("An approved artwork version cannot be changed. Create a new version instead.");
      const next = { ...row, ...(patch as Partial<VersionRow>), updated_at: new Date().toISOString() } as VersionRow;
      rows.set(id, next);
      return structuredClone(next);
    },
    async approve(id) {
      const row = get(id);
      if (row.status === "approved") return structuredClone(row);
      const problems = approvalProblems(row);
      if (problems.length) throw new Error(problems.join(" "));
      for (const other of rows.values()) if (other.status === "approved") rows.set(other.id, { ...other, status: "superseded" });
      const next = { ...row, status: "approved", processing: "ready", approved_at: new Date().toISOString() } as VersionRow;
      rows.set(id, next);
      return structuredClone(next);
    },
    async discard(id) {
      const row = get(id);
      if (row.status !== "draft") throw new Error("Only a draft can be discarded.");
      rows.delete(id);
      for (const key of [...blobs.keys()]) if (key.startsWith(`${productId}/${id}/`)) blobs.delete(key);
    },
    async putFile(path, blob) {
      blobs.set(path, blob);
    },
    async readFile(path) {
      const blob = blobs.get(path);
      if (!blob) throw new Error(`File not found: ${path.split("/").pop()}`);
      return blob;
    },
  };
}
