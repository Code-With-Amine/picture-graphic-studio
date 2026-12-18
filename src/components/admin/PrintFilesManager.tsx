"use client";

import { useId, useState } from "react";
import { removePrintFile } from "@/app/admin/_actions/products";
import { TrashIcon, UploadIcon } from "@/components/ui/icons";
import { MAX_PRINT_FILE_BYTES, printFileLink } from "@/lib/admin/upload";
import type { PrintFileInfo } from "./product-form-types";

const size = (bytes: number | null) => (bytes == null ? "" : bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function PrintFilesManager({
  productSaved,
  files,
  queue,
  onQueue,
  onUnqueue,
  onDeleted,
}: {
  productSaved: boolean;
  files: PrintFileInfo[];
  queue: File[];
  onQueue: (files: File[]) => void;
  onUnqueue: (index: number) => void;
  onDeleted: (id: string) => void;
}) {
  const id = useId();
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function download(file: PrintFileInfo) {
    setMessage(null);
    setBusyId(file.id);
    try {
      window.open(await printFileLink(file.path), "_blank", "noopener,noreferrer");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not open the file.");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(file: PrintFileInfo) {
    if (!window.confirm(`Delete “${file.originalName ?? "this file"}” permanently?`)) return;
    setMessage(null);
    setBusyId(file.id);
    const result = await removePrintFile(file.id);
    setBusyId(null);
    if (result.ok) onDeleted(file.id);
    else setMessage(result.error);
  }

  return (
    <div>
      <p className="mb-4 rounded-xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink-muted">
        These are your <strong className="text-ink">original, full-resolution print files</strong>. They live in a private bucket: customers and the public website can
        never see or download them, and they&apos;re kept completely separate from the shop photos and from customers&apos; preview pictures.
      </p>

      {files.length > 0 && (
        <ul className="mb-4 divide-y divide-paper-line rounded-2xl border border-paper-line">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{f.originalName ?? f.path.split("/").pop()}</p>
                <p className="text-xs text-ink-muted">{[f.mimeType, size(f.sizeBytes)].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button type="button" onClick={() => download(f)} disabled={busyId === f.id} className="rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-ink/6 disabled:opacity-50">
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => remove(f)}
                  disabled={busyId === f.id}
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-ink-muted hover:bg-ink/6 hover:text-blush-deep disabled:opacity-50"
                  aria-label={`Delete ${f.originalName ?? "file"}`}
                >
                  <TrashIcon size={15} /> Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {queue.length > 0 && (
        <ul className="mb-4 divide-y divide-paper-line rounded-2xl border border-dashed border-paper-line">
          {queue.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{f.name}</p>
                <p className="text-xs text-ink-muted">{size(f.size)} · uploads when you save</p>
              </div>
              <button type="button" onClick={() => onUnqueue(i)} className="rounded-full px-3 py-1.5 text-sm font-semibold text-ink-muted hover:bg-ink/6 hover:text-blush-deep">
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {message && (
        <p role="alert" className="mb-3 text-sm font-medium text-blush-deep">
          {message}
        </p>
      )}

      <label
        htmlFor={`${id}-print`}
        className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-paper-line bg-paper/60 px-6 py-7 text-center transition hover:border-ink"
      >
        <UploadIcon size={24} className="text-ink-muted" />
        <span className="mt-2 text-sm font-semibold underline underline-offset-4">Add print files</span>
        <span className="mt-1 text-xs text-ink-muted">PDF, SVG, PNG, TIFF, AI, PSD… up to {MAX_PRINT_FILE_BYTES / 1024 / 1024} MB each{productSaved ? "" : " · saved with the product"}</span>
        <input
          id={`${id}-print`}
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            const tooBig = picked.filter((f) => f.size > MAX_PRINT_FILE_BYTES);
            if (tooBig.length) setMessage(`${tooBig.map((f) => f.name).join(", ")} is larger than ${MAX_PRINT_FILE_BYTES / 1024 / 1024} MB and was skipped.`);
            else setMessage(null);
            onQueue(picked.filter((f) => f.size <= MAX_PRINT_FILE_BYTES));
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}
