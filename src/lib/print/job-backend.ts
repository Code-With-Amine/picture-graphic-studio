/**
 * Everything the print-job screen asks of the outside world, in one place: the private file bucket and the
 * administrator-checked Server Actions. The real implementation talks to Supabase; a local test page swaps in
 * memory, the same way the artwork wizard swaps its store.
 */
import type { ProductionStore } from "./store";

export type BackendResult = { ok: true } | { ok: false; error: string };

export interface JobBackend {
  files: Pick<ProductionStore, "putFile" | "readFile">;
  registerFiles(jobId: string, files: unknown[], complete: boolean): Promise<BackendResult>;
  setStatus(jobId: string, status: string): Promise<BackendResult>;
  pinLine(lineId: string): Promise<BackendResult>;
  updateLine(lineId: string, edit: unknown): Promise<BackendResult>;
  deleteLine(lineId: string): Promise<BackendResult>;
  deleteJob(jobId: string): Promise<BackendResult>;
}
