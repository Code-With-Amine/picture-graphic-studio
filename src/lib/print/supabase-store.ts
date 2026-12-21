"use client";

import { approveArtworkVersion, createArtworkDraft, discardArtworkDraft, saveArtworkDraft, type VersionResult } from "@/app/admin/_actions/production";
import { BUCKETS } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import type { ProductionStore, VersionRow } from "./store";

const unwrap = (result: VersionResult): VersionRow => {
  if (!result.ok) throw new Error(result.error);
  return result.row;
};

/** Reads and writes files in the private print-production bucket as the signed-in administrator. */
export function createBucketFiles(): Pick<ProductionStore, "putFile" | "readFile"> {
  const bucket = () => createClient().storage.from(BUCKETS.printProduction);
  return {
    putFile: async (path, blob, contentType) => {
      const { error } = await bucket().upload(path, blob, { contentType, cacheControl: "60", upsert: true });
      if (error) throw new Error(`Upload failed (${path.split("/").pop()}): ${error.message}`);
    },
    readFile: async (path) => {
      const { data, error } = await bucket().download(path);
      if (error || !data) throw new Error(`Could not read ${path.split("/").pop()}: ${error?.message ?? "not found"}`);
      return data;
    },
  };
}

/**
 * The real store: versions are written by Server Actions (administrator re-checked, validated, then the
 * database's own guards), files go straight from the browser to the PRIVATE print-production bucket with
 * the signed-in administrator's session, and Storage's row level security decides.
 */
export function createSupabaseStore(productId: string): ProductionStore {
  return {
    productId,
    createDraft: async (versionId) => unwrap(await createArtworkDraft(productId, versionId)),
    saveDraft: async (versionId, patch) => unwrap(await saveArtworkDraft(versionId, patch)),
    approve: async (versionId) => unwrap(await approveArtworkVersion(versionId)),
    discard: async (versionId) => {
      const result = await discardArtworkDraft(versionId);
      if (!result.ok) throw new Error(result.error);
    },
    ...createBucketFiles(),
  };
}
