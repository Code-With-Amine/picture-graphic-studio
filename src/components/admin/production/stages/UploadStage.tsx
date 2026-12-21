"use client";

import { useRef, useState } from "react";
import { Card, Notice } from "@/components/admin/ui";
import { readOriginal, storeOriginal } from "../actions";
import { FileKindTag, Progress, RasterView, StageFooter, secondaryBtn } from "../shared";
import { emptyWork, type WizardCtx } from "../wizard";

const kb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export function UploadStage({ ctx }: { ctx: WizardCtx }) {
  const o = ctx.work.original;
  const [replacing, setReplacing] = useState(!o);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const hasDerived = !!ctx.row.prepared_path;

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setBusy("Checking the file…");
      const original = await readOriginal(ctx.worker, file);
      setBusy("Saving the original…");
      await storeOriginal(ctx, original);
      const first = ctx.variants.find((v) => v.widthMm && v.heightMm);
      ctx.setWork({
        ...emptyWork(),
        original,
        posterRaster: ctx.kind === "poster" ? original.raster : null,
        widthMm: ctx.kind === "sticker" ? first?.widthMm ?? 80 : first?.widthMm ?? 297,
        heightMm: ctx.kind === "sticker" ? 0 : first?.heightMm ?? 420,
      });
      setReplacing(false);
      ctx.go(ctx.kind === "sticker" ? "detect" : "prepare");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Card title="Original artwork" description="Upload the picture exactly as you have it. It is stored untouched; everything else is made from a copy.">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <FileKindTag kind="original" />
          <span className="text-xs text-ink-muted">PNG, JPEG, WebP or GIF · up to about 25 megapixels · never modified</span>
        </div>

        {o && !replacing && (
          <div className="grid gap-5 sm:grid-cols-[220px_1fr]">
            <RasterView raster={o.raster} label="The uploaded original" maxPx={440} className="w-full" />
            <dl className="grid content-start gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="text-ink-muted">File</dt><dd className="break-all font-semibold">{o.name}</dd></div>
              <div><dt className="text-ink-muted">Format</dt><dd className="font-semibold uppercase">{o.facts.format}</dd></div>
              <div><dt className="text-ink-muted">Size</dt><dd className="font-semibold">{o.facts.width || o.raster.width} × {o.facts.height || o.raster.height} px · {kb(o.blob.size)}</dd></div>
              <div><dt className="text-ink-muted">Transparency</dt><dd className="font-semibold">{o.alpha.verdict === "cutout" ? "Yes, a real cut-out" : o.alpha.verdict === "ambiguous" ? "Partly (needs a decision)" : "None: every pixel is opaque"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-ink-muted">Checksum</dt><dd className="break-all font-mono text-xs">{o.sha256}</dd></div>
              {o.downscaled && <div className="sm:col-span-2 text-xs text-ink-muted">The picture is very large, so the studio works on a reduced copy. The original file stays at full size.</div>}
            </dl>
          </div>
        )}

        {o?.facts.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}

        {replacing ? (
          <div>
            {o && hasDerived && <Notice tone="warn">Replacing the original starts the preparation again: the prepared picture and vector of this draft are cleared. Approved versions are never touched. Pictures already in the shop gallery stay until you generate and save new ones.</Notice>}
            <label
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); void pick(e.dataTransfer.files[0]); }}
              className={`mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed px-6 py-12 text-center transition ${over ? "border-ink bg-gold-soft/50" : "border-paper-line bg-paper-white hover:border-ink/40"}`}
            >
              <span className="font-display text-lg font-semibold">Drop the artwork here, or click to choose</span>
              <span className="text-sm text-ink-muted">A transparent PNG gives the cleanest sticker. A JPEG works too: you can remove its background in the next step.</span>
              <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} disabled={!!busy} />
            </label>
            {o && <button type="button" onClick={() => setReplacing(false)} className="mt-3 text-sm font-semibold underline underline-offset-4">Keep the current original</button>}
          </div>
        ) : (
          <button type="button" onClick={() => setReplacing(true)} className={secondaryBtn}>Replace the original…</button>
        )}

        <Progress message={busy} error={error} />
      </div>
      <StageFooter onNext={o && !replacing ? () => ctx.go(ctx.kind === "sticker" ? "detect" : "prepare") : undefined} />
    </Card>
  );
}
