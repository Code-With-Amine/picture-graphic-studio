"use client";

import { useMemo, useState } from "react";
import { Notice } from "@/components/admin/ui";
import { useObjectUrl } from "@/lib/creator/hooks";
import type { JobFile, JobOutput } from "@/lib/print/job";
import { secondaryBtn } from "./shared";

const kb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const KIND: Record<JobFile["kind"], string> = { stickers: "Sticker sheet", cutlines: "Cut lines only", poster: "Poster", summary: "Summary", "summary-csv": "Summary (CSV)" };

/** What a checked file measured, in words: stickers and spacing for sheets, resolution for anything with pictures. */
function fileFacts(f: JobFile): string[] {
  const m = f.validation?.measured;
  if (!m) return [];
  const out: string[] = [];
  if (f.kind === "stickers" || f.kind === "cutlines") {
    out.push(`${m.stickers} stickers`);
    if (Number.isFinite(m.minSpacingMm)) out.push(`min spacing ${m.minSpacingMm.toFixed(1)} mm`);
  }
  if (m.minDpi) out.push(`${Math.round(m.minDpi)} dpi`);
  return out;
}

/** One generated file: what it is, whether it passed its checks, and its own download link. */
function FileCard({ file: f, selected, onPreview }: { file: JobFile; selected: boolean; onPreview: () => void }) {
  // the Blob is plain memory; its object URL is made and revoked by the hook, which survives React's development double-mount
  const blob = useMemo(() => new Blob([f.bytes as BlobPart], { type: f.mime }), [f]);
  const url = useObjectUrl(blob);
  const failed = f.validation?.checks.filter((c) => !c.ok) ?? [];
  return (
    <li className={`rounded-2xl p-4 ring-1 ${selected ? "bg-gold-soft/40 ring-ink/30" : "bg-paper-white ring-ink/5"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="break-all text-sm font-semibold">{f.name}</p>
        {f.validation ? (
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${f.validation.ok ? "bg-pearl-mint" : "bg-blush-soft"}`}>{f.validation.ok ? "Checked ✓" : "Failed checks"}</span>
        ) : (
          <span className="rounded-full bg-paper-deep px-2.5 py-1 text-[11px] font-bold uppercase">{KIND[f.kind]}</span>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-muted">{[KIND[f.kind], f.kind === "summary-csv" ? null : `${f.pages} page${f.pages === 1 ? "" : "s"}`, kb(f.bytes.length), ...fileFacts(f)].filter(Boolean).join(" · ")}</p>
      {failed.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-blush-deep">{failed.map((c) => <li key={c.id}>{c.label}{c.detail ? ` (${c.detail})` : ""}</li>)}</ul>}
      {f.warnings.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-ink-muted">{f.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <div className="mt-3 flex flex-wrap gap-2">
        {f.mime === "application/pdf" && <button type="button" className={secondaryBtn} onClick={onPreview}>Preview</button>}
        {url && <a className={secondaryBtn} href={url} download={f.name}>Download</a>}
        {f.validation && (
          <details className="w-full text-xs text-ink-muted"><summary className="cursor-pointer font-semibold">All checks ({f.validation.checks.length})</summary>
            <ul className="mt-1 space-y-0.5">{f.validation.checks.map((c) => <li key={c.id}>{c.ok ? "✓" : c.severity === "error" ? "✗" : "!"} {c.label}{c.detail ? ` — ${c.detail}` : ""}</li>)}</ul>
          </details>
        )}
      </div>
    </li>
  );
}

function PdfPreview({ file }: { file: JobFile }) {
  const blob = useMemo(() => new Blob([file.bytes as BlobPart], { type: file.mime }), [file]);
  const url = useObjectUrl(blob);
  if (!url) return null;
  return (
    <section aria-label={`Preview of ${file.name}`}>
      <h4 className="mb-2 text-sm font-semibold">Preview: {file.name}</h4>
      <iframe key={url} src={url} title={`Preview of ${file.name}`} className="h-[72vh] w-full rounded-2xl bg-paper-deep ring-1 ring-ink/10" />
    </section>
  );
}

/** The files a job produced: what is in each, whether it passed its checks, a preview of the PDF and a download. */
export function JobFilesView({ output }: { output: JobOutput }) {
  const firstPdf = Math.max(0, output.files.findIndex((f) => f.kind === "stickers" || f.kind === "poster"));
  const [sel, setSel] = useState(firstPdf);
  const file = output.files[sel];
  const s = output.summary;
  const posterCount = output.files.filter((f) => f.kind === "poster").length;

  return (
    <div className="space-y-5">
      {output.problems.map((p) => <Notice key={p} tone="error">{p}</Notice>)}
      {output.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
      {s.unprocessed.length > 0 && (
        <Notice tone="error">
          <strong>Could not be processed automatically:</strong>
          <ul className="mt-1 list-disc pl-5">{s.unprocessed.map((u) => <li key={`${u.design}-${u.reason}`}><strong>{u.design}</strong>: {u.reason}</li>)}</ul>
        </Notice>
      )}

      <div className="overflow-x-auto rounded-2xl bg-paper-white ring-1 ring-ink/5">
        <table className="w-full text-left text-sm">
          <caption className="px-4 pt-3 text-left text-sm font-semibold">Order summary · {s.reference}{s.totalSheets > 0 ? ` · ${s.totalSheets} sticker sheet${s.totalSheets === 1 ? "" : "s"} (${s.sheets.map((x) => `${x.count} × ${x.format}`).join(", ")})` : ""}{posterCount > 0 ? ` · ${posterCount} poster PDF${posterCount === 1 ? "" : "s"}` : ""}</caption>
          <thead className="text-xs text-ink-muted"><tr><th className="px-4 py-2">Design</th><th className="px-4 py-2">Finished size</th><th className="px-4 py-2">Qty</th><th className="px-4 py-2">Placed</th><th className="px-4 py-2">Where</th></tr></thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={`${r.design}-${r.sizeLabel}-${r.placement}`} className="border-t border-paper-line">
                <td className="px-4 py-2">{r.design} <span className="text-xs text-ink-muted">· {r.kind}</span></td>
                <td className="px-4 py-2">{`${Math.round(r.widthMm * 10) / 10} × ${Math.round(r.heightMm * 10) / 10} mm`}{r.sizeLabel && !/mm$/.test(r.sizeLabel) ? <span className="text-xs text-ink-muted"> · {r.sizeLabel}</span> : null}</td>
                <td className="px-4 py-2">{r.quantity}</td>
                <td className={`px-4 py-2 ${r.placed < r.quantity ? "font-bold text-blush-deep" : ""}`}>{r.placed}</td>
                <td className="px-4 py-2">{r.placement}{r.problem ? <span className="ml-2 font-semibold text-blush-deep">{r.problem}</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="grid gap-3 md:grid-cols-2">
        {output.files.map((f, i) => <FileCard key={f.name} file={f} selected={sel === i} onPreview={() => setSel(i)} />)}
      </ul>

      {file && file.mime === "application/pdf" && <PdfPreview file={file} />}
    </div>
  );
}
