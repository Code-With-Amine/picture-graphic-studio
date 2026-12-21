"use client";

import { deletePrintJob, deletePrintJobLine, pinPrintJobLine, registerJobFiles, setPrintJobStatus, updatePrintJobLine } from "@/app/admin/_actions/production";
import type { JobBackend } from "./job-backend";
import { createBucketFiles } from "./supabase-store";

/** The real backend: Server Actions (administrator re-checked on the server) and the private Storage bucket. */
export function createServerJobBackend(): JobBackend {
  return {
    files: createBucketFiles(),
    registerFiles: (jobId, files, complete) => registerJobFiles(jobId, files, complete),
    setStatus: (jobId, status) => setPrintJobStatus(jobId, status),
    pinLine: (lineId) => pinPrintJobLine(lineId),
    updateLine: (lineId, edit) => updatePrintJobLine(lineId, edit),
    deleteLine: (lineId) => deletePrintJobLine(lineId),
    deleteJob: (jobId) => deletePrintJob(jobId),
  };
}
