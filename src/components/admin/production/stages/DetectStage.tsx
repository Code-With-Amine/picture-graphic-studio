"use client";

import { useState } from "react";
import { Card, Notice } from "@/components/admin/ui";
import type { Raster, StickerSource } from "@/lib/print/types";
import { BackgroundEditor } from "./BackgroundEditor";
import { Progress, RasterView, Slider, StageFooter, secondaryBtn } from "../shared";
import type { WizardCtx } from "../wizard";

interface Cut {
  raster: Raster;
  method: "flat" | "smart" | "saved";
  removed: number;
  recommendation: "good" | "review" | "complex";
  confidence: number | null;
  notes: string[];
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function DetectStage({ ctx }: { ctx: WizardCtx }) {
  const o = ctx.work.original;
  const [choice, setChoice] = useState<StickerSource | null>(ctx.work.source ?? (o?.alpha.verdict === "cutout" ? "transparent" : null));
  const [cut, setCut] = useState<Cut | null>(ctx.work.cutout ? { raster: ctx.work.cutout, method: "saved", removed: 0, recommendation: "review", confidence: null, notes: [] } : null);
  const [corner, setCorner] = useState(ctx.work.cornerMm);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!o) return <Notice tone="warn">Upload the artwork first.</Notice>;
  const a = o.alpha;
  const verdictTitle = { cutout: "Genuine transparency found", opaque: "No transparency: the picture is a full rectangle", ambiguous: "Some transparency, but it needs your decision", empty: "The picture is empty" }[a.verdict];

  async function runCut(method: "flat" | "smart", hints: Uint8Array | null) {
    setError(null);
    setBusy(method === "flat" ? "Removing the background…" : "Cutting out the subject… this can take up to 20 seconds.");
    try {
      if (method === "flat") {
        const r = await ctx.worker.call("matte", { raster: o!.raster, hints });
        setCut({ raster: r.raster, method, removed: r.removedFraction, recommendation: r.recommendation, confidence: r.confidence, notes: r.notes });
      } else {
        const r = await ctx.worker.call("grabcut", { raster: o!.raster, hints }, { onProgress: (m) => setBusy(m) });
        setCut({ raster: r.raster, method, removed: r.removedFraction, recommendation: "review", confidence: null, notes: ["The smart cut-out finishes by following colour edges. Check the outline and refine anything it missed."] });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function choose(c: StickerSource) {
    setChoice(c);
    setEditing(false);
    if (c === "background-removed" && !cut && !busy) void runCut("flat", null);
  }

  function next() {
    const raster = choice === "background-removed" ? cut?.raster ?? null : null;
    const same = ctx.work.source === choice && ctx.work.cutout === raster && ctx.work.cornerMm === corner;
    ctx.setWork(() => (same ? {} : { source: choice, cutout: raster, cornerMm: corner, prep: null, preparedSaved: false, vector: null, galleryStale: true }));
    ctx.setConfig((c) => ({ ...c, source: choice ?? undefined }));
    ctx.go("prepare");
  }

  const canNext = choice === "transparent" || choice === "whole-image" || (choice === "background-removed" && !!cut && !busy);
  const options: Array<{ id: StickerSource; title: string; text: string; disabled?: string }> = [
    { id: "transparent", title: "Use the transparency", text: "The sticker follows the artwork's own outline.", disabled: a.verdict === "opaque" || a.verdict === "empty" ? "This picture has no transparent area to follow." : undefined },
    { id: "background-removed", title: "Remove the background", text: "Cuts the subject out of its background, free and inside your browser. You can correct it by hand." },
    { id: "whole-image", title: "Keep the whole picture", text: "The sticker is the full picture with a clean outline around its outer edge." },
  ];

  return (
    <Card title="What kind of artwork is this?" description="The studio looks at the actual pixels, not the file name: a PNG is not automatically transparent.">
      <div className="space-y-6">
        <section aria-labelledby="detect-h" className="grid gap-5 sm:grid-cols-[200px_1fr]">
          <RasterView raster={o.raster} label="The original" maxPx={400} className="w-full" />
          <div className="space-y-2 text-sm">
            <h3 id="detect-h" className="font-semibold">{verdictTitle}</h3>
            <ul className="list-disc space-y-1 pl-5 text-ink-muted">
              {a.reasons.map((r) => <li key={r}>{r}</li>)}
              <li>{pct(a.transparentFraction)} of the pixels are see-through · the subject covers {pct(a.subjectFraction)}</li>
              {a.subjectBox && <li>Subject box: {a.subjectBox.w} × {a.subjectBox.h} px</li>}
            </ul>
            {a.shadowSuspected && <Notice tone="warn">A soft shadow seems to be baked into the picture. It would become part of the sticker&rsquo;s shape; consider removing it from the artwork.</Notice>}
            {(a.touches.left || a.touches.right || a.touches.top || a.touches.bottom) && a.verdict === "cutout" && <Notice tone="warn">The artwork reaches the picture&rsquo;s edge, so its outline may be cut flat there.</Notice>}
          </div>
        </section>

        <fieldset className="grid gap-3 md:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">How should the sticker be shaped?</legend>
          {options.map((opt) => (
            <label key={opt.id} className={`flex cursor-pointer flex-col gap-1 rounded-2xl border p-4 transition ${choice === opt.id ? "border-ink bg-gold-soft/40 shadow-sm" : "border-paper-line bg-paper-white hover:border-ink/40"} ${opt.disabled ? "pointer-events-none opacity-50" : ""}`}>
              <span className="flex items-center gap-2">
                <input type="radio" name="sticker-source" value={opt.id} checked={choice === opt.id} disabled={!!opt.disabled || !!busy} onChange={() => choose(opt.id)} className="accent-ink" />
                <span className="font-semibold">{opt.title}</span>
                {opt.id === "transparent" && a.verdict === "cutout" && <span className="rounded-full bg-pearl-mint px-2 py-0.5 text-[11px] font-bold">Recommended</span>}
              </span>
              <span className="pl-6 text-sm text-ink-muted">{opt.disabled ?? opt.text}</span>
            </label>
          ))}
        </fieldset>

        {choice === "background-removed" && (
          <section aria-label="Background removal" className="space-y-4 rounded-2xl bg-paper-white p-4 ring-1 ring-ink/5">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => void runCut("flat", null)}>Quick cut-out</button>
              <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => void runCut("smart", null)}>Smart cut-out (slower, for busy backgrounds)</button>
              {cut && <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => setEditing((v) => !v)}>{editing ? "Close the brush" : "Refine with the brush"}</button>}
            </div>
            <Progress message={busy} error={error} />
            {cut && !editing && (
              <div className="grid gap-4 sm:grid-cols-2">
                <figure><RasterView raster={o.raster} label="Before" maxPx={560} className="w-full" /><figcaption className="mt-1 text-xs text-ink-muted">Before</figcaption></figure>
                <figure><RasterView raster={cut.raster} label="After: background removed" maxPx={560} className="w-full" /><figcaption className="mt-1 text-xs text-ink-muted">After · {pct(cut.removed)} removed{cut.confidence !== null ? ` · confidence ${pct(cut.confidence)}` : ""}</figcaption></figure>
              </div>
            )}
            {cut && cut.recommendation !== "good" && !editing && (
              <Notice tone="warn">
                The automatic result may not be exact{cut.method === "flat" ? " (the background is not one even colour)" : ""}. Please look at the edges. {cut.method === "flat" ? "Try the smart cut-out, then " : ""}Use the brush to fix anything it got wrong before continuing.
              </Notice>
            )}
            {cut?.notes.map((n) => <p key={n} className="text-xs text-ink-muted">{n}</p>)}
            {cut && editing && <BackgroundEditor original={o.raster} cutout={cut.raster} busy={!!busy} onApply={(h) => void runCut(cut.method === "smart" ? "smart" : "flat", h).then(() => setEditing(false))} />}
          </section>
        )}

        {choice === "whole-image" && (
          <section aria-label="Whole picture" className="max-w-md space-y-3">
            <Slider id="corner" label="Rounded corners" value={corner} min={0} max={20} step={0.5} unit=" mm" hint="Softens the picture's corners so the cut is a clean rounded rectangle. 0 keeps square corners." onChange={setCorner} />
          </section>
        )}
      </div>
      <StageFooter onBack={() => ctx.go("upload")} onNext={next} nextDisabled={!canNext} busy={!!busy} />
    </Card>
  );
}
