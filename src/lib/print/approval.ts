import type { VersionRow } from "./store";

/**
 * Everything that must be true before a version may be approved, in words an administrator can act on.
 * The database enforces the same rules (admin_approve_artwork_version); this gives the friendly version
 * first, and the in-memory store used for local testing applies it too.
 */
export function approvalProblems(v: Pick<VersionRow, "kind" | "status" | "processing" | "prepared_path" | "prepared_sha256" | "print_mode" | "vector_path" | "width_mm" | "height_mm" | "outline_fingerprint" | "outline_algorithm" | "original_path">): string[] {
  const problems: string[] = [];
  if (v.status !== "draft") problems.push("Only a draft can be approved.");
  if (v.processing === "failed") problems.push("This version failed processing. Fix the problem or start a new version.");
  if (!v.original_path) problems.push("Upload the original artwork first.");
  if (!v.prepared_path || !v.prepared_sha256) problems.push("Prepare the artwork first: the print-ready raster has not been saved.");
  if (!v.print_mode) problems.push("Choose how the print file carries the artwork (vector or raster).");
  if (v.print_mode === "vector" && !v.vector_path) problems.push("Vector printing needs the vectorised file: run and approve the vectorisation, or choose raster.");
  if (v.kind === "sticker") {
    if (!v.width_mm || !v.height_mm) problems.push("Set the sticker size.");
    if (!v.outline_fingerprint || !v.outline_algorithm) problems.push("The cut path has not been generated yet.");
  }
  return problems;
}
