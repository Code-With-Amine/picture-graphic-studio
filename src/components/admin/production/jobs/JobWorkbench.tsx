"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Card, Notice, StatusBadge, inputClass } from "@/components/admin/ui";
import { useObjectUrl } from "@/lib/creator/hooks";
import type { JobOutput } from "@/lib/print/job";
import { assembleJobInput, type RunnerLine } from "@/lib/print/job-runner";
import type { JobLine } from "@/lib/print/queries";
import { createRunnerDeps } from "@/lib/print/runner-client";
import type { JobBackend } from "@/lib/print/job-backend";
import { createServerJobBackend } from "@/lib/print/server-job-backend";
import type { PrintSettings, SheetChoice } from "@/lib/print/types";
import { createPrintWorker } from "@/lib/print/worker/client";
import type { Tables } from "@/lib/supabase/database.types";
import { JobFilesView } from "../JobFilesView";
import { Progress, secondaryBtn } from "../shared";

type JobRow = Tables<"print_jobs">;
type FileRow = Tables<"print_job_files">;

const asSheet = (v: string): SheetChoice => (v === "A4" || v === "A3" ? v : "auto");
const mmText = (n: number | null) => (n === null || n === undefined ? "?" : `${Math.round(Number(n) * 10) / 10}`);
const kb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const SIZE_PROBLEM = "This size has no physical dimensions";

const toRunnerLine = (l: JobLine): RunnerLine => ({
  id: l.id,
  productName: l.product_name,
  kind: l.kind === "poster" ? "poster" : "sticker",
  sizeLabel: l.size_label,
  material: l.material,
  quantity: l.quantity,
  widthMm: l.width_mm === null ? null : Number(l.width_mm),
  heightMm: l.height_mm === null ? null : Number(l.height_mm),
  problem: l.problem,
  version: l.version
    ? {
        id: l.version.id,
        version: l.version.version,
        kind: l.version.kind,
        status: l.version.status,
        prepared_path: l.version.prepared_path,
        prepared_sha256: l.version.prepared_sha256,
        vector_path: l.version.vector_path,
        print_mode: l.version.print_mode,
        width_mm: l.version.width_mm === null ? null : Number(l.version.width_mm),
        height_mm: l.version.height_mm === null ? null : Number(l.version.height_mm),
        config: l.version.config,
        outline_algorithm: l.version.outline_algorithm,
        outline_fingerprint: l.version.outline_fingerprint,
      }
    : null,
});

const statusTone = (s: string) => (s === "ready" || s === "printed" ? "live" : s === "cancelled" ? "warn" : "draft");

export function JobWorkbench({ job, lines, files, settings, backend, onChanged, onDeleted }: { job: JobRow; lines: JobLine[]; files: FileRow[]; settings: PrintSettings; backend?: JobBackend; onChanged?: () => void; onDeleted?: () => void }) {
  const router = useRouter();
  const be = useMemo(() => backend ?? createServerJobBackend(), [backend]);
  const changed = onChanged ?? (() => router.refresh());
  const worker = useMemo(() => createPrintWorker(), []);
  useEffect(() => () => worker.dispose(), [worker]);
  const bucket = be.files;

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [output, setOutput] = useState<JobOutput | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const usable = lines.filter((l) => l.version).length;
  const unresolved = lines.filter((l) => !l.version).length;
  const frozen = job.status === "printed" || job.status === "cancelled";

  async function build() {
    setError(null);
    setSavedNote(null);
    setOutput(null);
    setNotes([]);
    try {
      setBusy("Reading the approved artwork…");
      const { input, notes: n } = await assembleJobInput(
        { reference: job.reference, createdAt: job.created_at, sheetChoice: asSheet(job.sheet_choice), settings, lines: lines.map(toRunnerLine) },
        createRunnerDeps(bucket, worker, setBusy),
      );
      setNotes(n);
      setBusy("Building the print files…");
      setOutput(await worker.call("buildJob", input, { onProgress: setBusy }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!output) return;
    setError(null);
    try {
      const records = [];
      for (const [i, f] of output.files.entries()) {
        setBusy(`Saving ${f.name} (${i + 1} of ${output.files.length})…`);
        await bucket.putFile(`jobs/${job.id}/${f.name}`, new Blob([f.bytes as BlobPart], { type: f.mime }), f.mime);
        records.push({
          name: f.name,
          kind: f.kind,
          format: f.format ?? null,
          mime_type: f.mime,
          size_bytes: f.bytes.length,
          sha256: f.sha256,
          pages: f.pages,
          valid: f.validation ? f.validation.ok : true,
          validation: f.validation ? JSON.parse(JSON.stringify(f.validation)) : null,
        });
      }
      setBusy("Recording the files…");
      const result = await be.registerFiles(job.id, records, output.ok);
      if (!result.ok) throw new Error(result.error);
      setSavedNote(output.ok ? "Saved. The order is ready to print." : `Saved, but the order is not ready: ${output.problems.length ? output.problems.slice(0, 3).join(" ") : "an item could not be processed"} It stays a draft until every item can be processed.`);
      setOutput(null);
      changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function status(next: string) {
    setError(null);
    const r = await be.setStatus(job.id, next);
    if (!r.ok) return setError(r.error);
    changed();
  }

  return (
    <div className="space-y-6">
      <Card title="Items" description="Each item is pinned to the print artwork that was approved when the job was created. Approving a newer version later never changes this order.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="text-xs text-ink-muted">
              <tr><th className="py-2 pr-4">Item</th><th className="py-2 pr-4">Size</th><th className="py-2 pr-4">Qty</th><th className="py-2 pr-4">Artwork</th><th className="py-2 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <LineRow key={l.id} line={l} locked={frozen} backend={be} onChanged={changed} onError={setError} />
              ))}
            </tbody>
          </table>
        </div>
        {unresolved > 0 && <div className="mt-4"><Notice tone="warn">{unresolved} item{unresolved === 1 ? " has" : "s have"} no artwork yet. They are listed in the summary as not processed. Approve the print artwork for the product, then choose “Use approved artwork” on the item.</Notice></div>}
      </Card>

      <Card title="Print files" description="Built in your browser from the pinned artwork: sticker sheets with the cut lines on their own layer, the same sheets as cut lines only, one PDF for each poster size, and a summary.">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void build()} disabled={!!busy || usable === 0 || frozen} className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50">
              {files.length ? "Build the files again" : "Build the print files"}
            </button>
            {output && (
              <button type="button" onClick={() => void save()} disabled={!!busy || frozen} className="inline-flex h-11 items-center rounded-full border border-ink bg-paper-white px-6 text-sm font-semibold transition hover:bg-white disabled:pointer-events-none disabled:opacity-50">
                Save these files with the order
              </button>
            )}
            {usable === 0 && <p className="text-sm text-ink-muted">Nothing to build yet: none of the items has approved artwork.</p>}
          </div>
          <Progress message={busy} error={error} />
          {savedNote && <p role="status" className="rounded-2xl bg-pearl-mint px-4 py-3 text-sm font-medium">{savedNote}</p>}
          {notes.map((n) => <Notice key={n} tone="info">{n}</Notice>)}
          {output && <JobFilesView output={output} />}
        </div>
      </Card>

      <StoredFiles job={job} files={files} reader={bucket.readFile} />

      <Card title="Status">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge tone={statusTone(job.status)}>{job.status}</StatusBadge>
          <span className="text-sm text-ink-muted">Created {when.format(new Date(job.created_at))}</span>
          <div className="ml-auto flex flex-wrap gap-2">
            {job.status === "ready" && <button type="button" className={secondaryBtn} onClick={() => void status("printed")}>Mark as printed</button>}
            {(job.status === "draft" || job.status === "ready") && <button type="button" className={secondaryBtn} onClick={() => void status("cancelled")}>Cancel the job</button>}
            {(job.status === "printed" || job.status === "cancelled") && <button type="button" className={secondaryBtn} onClick={() => void status("draft")}>Reopen as a draft</button>}
            <DeleteJob jobId={job.id} backend={be} onDeleted={onDeleted} onError={setError} />
          </div>
        </div>
      </Card>
    </div>
  );
}

function DeleteJob({ jobId, backend, onDeleted, onError }: { jobId: string; backend: JobBackend; onDeleted?: () => void; onError: (m: string) => void }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" className={secondaryBtn} onClick={() => setSure(true)}>Delete the job…</button>;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-blush/30 py-1 pl-4 pr-1 text-sm">
      Delete the job and its saved files for good?
      <button type="button" className="inline-flex h-9 items-center rounded-full bg-blush-deep px-4 text-sm font-semibold text-white" onClick={async () => {
        const r = await backend.deleteJob(jobId);
        if (!r.ok) { onError(r.error); setSure(false); return; }
        if (onDeleted) onDeleted();
        else router.push("/admin/print-jobs");
      }}>Yes, delete</button>
      <button type="button" className="inline-flex h-9 items-center rounded-full px-3 text-sm font-semibold" onClick={() => setSure(false)}>Keep</button>
    </span>
  );
}

function LineRow({ line: l, locked, backend, onChanged, onError }: { line: JobLine; locked: boolean; backend: JobBackend; onChanged: () => void; onError: (m: string) => void }) {
  const [qty, setQty] = useState(String(l.quantity));
  const [w, setW] = useState(l.width_mm === null ? "" : String(l.width_mm));
  const [h, setH] = useState(l.height_mm === null ? "" : String(l.height_mm));
  const [working, setWorking] = useState(false);
  const needsSize = !!l.problem && l.problem.startsWith(SIZE_PROBLEM);
  const sizeChanged = needsSize && (w !== (l.width_mm === null ? "" : String(l.width_mm)) || h !== (l.height_mm === null ? "" : String(l.height_mm)));
  const dirty = qty !== String(l.quantity) || sizeChanged;

  async function act(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setWorking(true);
    const r = await fn();
    setWorking(false);
    if (!r.ok) return onError(r.error ?? "That did not work.");
    onChanged();
  }

  const v = l.version;
  return (
    <tr className="border-t border-paper-line align-top">
      <td className="py-3 pr-4">
        <p className="font-semibold">{l.product_name}</p>
        <p className="text-xs text-ink-muted">{l.kind}{l.size_label ? ` · ${l.size_label}` : ""}{l.material ? ` · ${l.material}` : ""}</p>
      </td>
      <td className="py-3 pr-4">
        {needsSize ? (
          <span className="flex items-center gap-1.5">
            <input aria-label={`Width in mm for ${l.product_name}`} inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} disabled={locked} className={`${inputClass} !h-9 !w-20`} />×
            <input aria-label={`Height in mm for ${l.product_name}`} inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} disabled={locked} className={`${inputClass} !h-9 !w-20`} />mm
          </span>
        ) : l.width_mm && l.height_mm ? (
          `${mmText(l.width_mm)} × ${mmText(l.height_mm)} mm`
        ) : l.width_mm ? (
          `${mmText(l.width_mm)} mm wide`
        ) : l.height_mm ? (
          `${mmText(l.height_mm)} mm tall`
        ) : (
          "—"
        )}
      </td>
      <td className="py-3 pr-4">
        <input aria-label={`Quantity for ${l.product_name}`} type="number" min={1} max={10000} value={qty} onChange={(e) => setQty(e.target.value)} disabled={locked} className={`${inputClass} !h-9 !w-20`} />
      </td>
      <td className="py-3 pr-4">
        {v ? (
          <span>
            Version {v.version} · {v.print_mode === "vector" ? "vector" : "picture"}
            {v.status === "superseded" && <span className="block text-xs text-ink-muted">Kept for this order; a newer version exists.</span>}
            {v.status === "draft" && <span className="block text-xs font-semibold text-blush-deep">Not approved: cannot be printed.</span>}
          </span>
        ) : (
          <span className="text-blush-deep">
            <span className="font-medium">{l.problem ?? "No artwork"}</span>
            {l.product_id && <Link href={`/admin/products/${l.product_id}/production`} className="mt-0.5 block text-xs font-semibold underline underline-offset-2">Prepare the artwork</Link>}
          </span>
        )}
      </td>
      <td className="py-3 text-right">
        <div className="flex flex-wrap justify-end gap-1.5">
          {dirty && (
            <button type="button" className={secondaryBtn} disabled={working || locked} onClick={() => void act(() => backend.updateLine(l.id, { quantity: Number(qty), ...(needsSize ? { width_mm: w.trim() ? Number(w) : null, height_mm: h.trim() ? Number(h) : null } : {}) }))}>Save</button>
          )}
          {!l.artwork_version_id && l.product_id && (
            <button type="button" className={secondaryBtn} disabled={working || locked} onClick={() => void act(() => backend.pinLine(l.id))}>Use approved artwork</button>
          )}
          <button type="button" className={secondaryBtn} disabled={working || locked} onClick={() => void act(() => backend.deleteLine(l.id))} aria-label={`Remove ${l.product_name} from the job`}>Remove</button>
        </div>
      </td>
    </tr>
  );
}

/** The files saved with the job: what they are, whether they passed their checks, a preview and a download. */
function StoredFiles({ job, files, reader }: { job: JobRow; files: FileRow[]; reader: (path: string) => Promise<Blob> }) {
  const [preview, setPreview] = useState<{ name: string; blob: Blob } | null>(null);
  const previewUrl = useObjectUrl(preview?.blob ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);

  if (!files.length) return null;

  async function load(f: FileRow) {
    setErr(null);
    setLoading(f.name);
    try {
      return await reader(f.path);
    } catch (e) {
      setErr((e as Error).message);
      return null;
    } finally {
      setLoading(null);
    }
  }

  async function download(f: FileRow) {
    const blob = await load(f);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return (
    <Card title="Saved files" description={`Saved with ${job.reference}. Open one to look at the sheet before you download it.`}>
      <ul className="grid gap-3 md:grid-cols-2">
        {files.map((f) => {
          const v = f.validation as { ok?: boolean; checks?: Array<{ id: string; label: string; ok: boolean; severity?: string; detail?: string }> } | null;
          const failed = v?.checks?.filter((c) => !c.ok && c.severity !== "warning") ?? [];
          return (
            <li key={f.id} className="rounded-2xl bg-paper p-4 ring-1 ring-ink/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="break-all text-sm font-semibold">{f.name}</p>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${f.valid ? "bg-pearl-mint" : "bg-blush-soft"}`}>{v ? (f.valid ? "Checked ✓" : "Failed checks") : f.kind}</span>
              </div>
              <p className="mt-1 text-xs text-ink-muted">{f.kind}{f.format ? ` · ${f.format}` : ""}{f.pages && f.kind !== "summary-csv" ? ` · ${f.pages} page${f.pages === 1 ? "" : "s"}` : ""} · {kb(f.size_bytes ?? 0)}{v?.checks ? ` · ${v.checks.length} checks` : ""}</p>
              {failed.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-blush-deep">{failed.map((c) => <li key={c.id}>{c.label}{c.detail ? ` (${c.detail})` : ""}</li>)}</ul>}
              <div className="mt-3 flex flex-wrap gap-2">
                {f.mime_type === "application/pdf" && <button type="button" className={secondaryBtn} disabled={loading === f.name} onClick={async () => { const blob = await load(f); if (blob) setPreview({ name: f.name, blob }); }}>{loading === f.name ? "Opening…" : "Preview"}</button>}
                <button type="button" className={secondaryBtn} disabled={loading === f.name} onClick={() => void download(f)}>Download</button>
              </div>
            </li>
          );
        })}
      </ul>
      {err && <p role="alert" className="mt-4 rounded-2xl bg-blush/30 px-4 py-3 text-sm font-medium">{err}</p>}
      {preview && previewUrl && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-3"><p className="text-sm font-semibold">{preview.name}</p><button type="button" className={secondaryBtn} onClick={() => setPreview(null)}>Close preview</button></div>
          <iframe title={`Preview of ${preview.name}`} src={previewUrl} className="h-[70vh] w-full rounded-2xl border border-paper-line bg-paper-white" />
        </div>
      )}
    </Card>
  );
}
