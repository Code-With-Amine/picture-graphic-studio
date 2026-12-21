"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, Notice } from "@/components/admin/ui";
import { compareRasters, recommendPrintMode, type Fidelity } from "@/lib/print/fidelity";
import { downscaleRgba } from "@/lib/print/image";
import { vectorSvgFile } from "@/lib/print/export";
import type { PrintMode, Raster } from "@/lib/print/types";
import { PRESETS, PRESET_ORDER, sanitizeSettings } from "@/lib/vector/presets";
import type { LoadedInfo } from "@/lib/vector/protocol";
import type { PresetId, VectorSettings } from "@/lib/vector/types";
import { useVectorEngine } from "@/lib/vector/useVectorEngine";
import { rasterizeSvg, saveVector } from "../actions";
import { CompareSlider, FileKindTag, Progress, Slider, StageFooter, Toggle, secondaryBtn } from "../shared";
import type { VectorWork, WizardCtx } from "../wizard";

const SIDE = 640;
const SLIDERS: Array<{ key: keyof VectorSettings; label: string; min: number; max: number; step: number; hint: string }> = [
  { key: "maxColors", label: "Colours", min: 2, max: 32, step: 1, hint: "How many colours the trace may use." },
  { key: "fineDetail", label: "Fine detail", min: 0, max: 100, step: 1, hint: "Higher keeps small features; lower gives bolder, simpler shapes." },
  { key: "smoothness", label: "Smoothness", min: 0, max: 100, step: 1, hint: "How much the traced curves are smoothed." },
  { key: "corners", label: "Sharp corners", min: 0, max: 100, step: 1, hint: "Higher keeps corners crisp instead of rounding them." },
  { key: "speckles", label: "Remove specks", min: 0, max: 100, step: 1, hint: "Drops tiny stray shapes." },
];

/** Why the saved print mode is what it is: the advice when it was followed, an honest note when the admin chose otherwise. */
function choiceReason(chosen: PrintMode, advice: { mode: PrintMode; reason: string }, fidelity: Fidelity | null): string {
  if (chosen === advice.mode) return advice.reason;
  if (chosen === "vector") return `Traced to vector by choice (match ${fidelity?.score ?? "?"}%), although the advice was to keep the high-resolution picture. ${advice.reason}`;
  return `The high-resolution picture was kept by choice, although the trace looked usable. ${advice.reason}`;
}

export function VectorStage({ ctx }: { ctx: WizardCtx }) {
  const { work } = ctx;
  const blob = work.preparedBlob;
  const reference: Raster | null = ctx.kind === "sticker" ? work.prep?.artwork ?? null : work.posterRaster;
  const [retrace, setRetrace] = useState(!work.vector);
  const [preset, setPreset] = useState<PresetId | null>(null);
  const [over, setOver] = useState<Partial<VectorSettings>>({});
  const [traced, setTraced] = useState<(VectorWork & { render: Raster; ref: Raster }) | null>(null);
  const [mode, setMode] = useState<PrintMode>(ctx.row.print_mode === "vector" ? "vector" : "raster");
  const [accepted, setAccepted] = useState(ctx.config.vector?.approved ?? false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const settingsFor = useCallback(
    (info: LoadedInfo | null): VectorSettings | null => (info ? sanitizeSettings({ ...PRESETS[preset ?? info.analysis.suggestedPreset].settings, ...over }) : null),
    [preset, over],
  );
  const engine = useVectorEngine(retrace ? blob : null, retrace ? settingsFor : null);

  // measure the trace against the prepared picture, at a size small enough to be quick
  useEffect(() => {
    const r = engine.result;
    if (!retrace || !r || !reference) return;
    let alive = true;
    void (async () => {
      const svg = vectorSvgFile(r.inner, r.width, r.height);
      const ref = downscaleRgba(reference, Math.min(reference.width, SIDE));
      const render = await rasterizeSvg(svg, ref.width, ref.height);
      const fidelity = compareRasters(ref, render);
      if (alive) setTraced({ svg, inner: r.inner, width: r.width, height: r.height, settings: r.settings, paths: r.pathCount, colors: r.palette.length, fidelity, saved: false, render, ref });
    })();
    return () => {
      alive = false;
    };
  }, [engine.result, retrace, reference]);

  // a vector that was saved earlier: show it against the picture without tracing again
  const [savedView, setSavedView] = useState<{ render: Raster; ref: Raster } | null>(null);
  useEffect(() => {
    const v = work.vector;
    if (retrace || !v || !reference) return;
    let alive = true;
    void (async () => {
      const ref = downscaleRgba(reference, Math.min(reference.width, SIDE));
      const render = await rasterizeSvg(v.svg, ref.width, ref.height);
      if (alive) setSavedView({ render, ref });
    })();
    return () => {
      alive = false;
    };
  }, [retrace, work.vector, reference]);

  const current: (VectorWork & { render: Raster; ref: Raster }) | null = retrace ? traced : work.vector && savedView ? { ...work.vector, ...savedView } : null;
  const fidelity: Fidelity | null = current?.fidelity ?? null;
  const advice = recommendPrintMode(engine.info?.analysis ?? engine.result?.analysis ?? null, fidelity);
  const tooLossy = !!fidelity && fidelity.score < 60;
  const canVector = !!current && !tooLossy;
  const effective: PrintMode = mode === "vector" && canVector ? "vector" : mode === "vector" ? "raster" : mode;
  const merged = { ...PRESETS[preset ?? engine.info?.analysis.suggestedPreset ?? "flat"].settings, ...over };

  async function save() {
    setError(null);
    try {
      if (effective === "vector" && !accepted && !(work.vector?.saved && !retrace)) throw new Error("Tick the box to confirm you compared the traced version with the original.");
      await saveVector(ctx, effective, choiceReason(effective, advice, fidelity), effective === "vector" ? accepted || !!work.vector?.saved : false, effective === "vector" ? (retrace ? traced ?? undefined : work.vector ?? undefined) : undefined);
      ctx.go("gallery");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  }

  if (!blob || !reference) return <Notice tone="warn">Save the prepared picture first.</Notice>;

  return (
    <Card title="Vector or high-resolution picture?" description="Vectorising is optional and never forced. Flat artwork usually traces well and stays sharp at any size; photos and smooth gradients keep more quality as a high-resolution picture.">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2"><FileKindTag kind="prepared" /><FileKindTag kind="vector" /></div>

        <fieldset className="grid gap-3 md:grid-cols-2">
          <legend className="sr-only">How the print file carries the artwork</legend>
          {([
            ["vector", "Vector", "Shapes and curves: sharp at any size and a small file. Best for logos, cartoons and flat colour.", !canVector],
            ["raster", "High-resolution picture", "The prepared picture itself, embedded at its full resolution. Best for photos, gradients and detailed art.", false],
          ] as const).map(([id, title, text, disabled]) => (
            <label key={id} className={`flex cursor-pointer flex-col gap-1 rounded-2xl border p-4 transition ${effective === id ? "border-ink bg-gold-soft/40 shadow-sm" : "border-paper-line bg-paper-white hover:border-ink/40"} ${disabled ? "opacity-60" : ""}`}>
              <span className="flex items-center gap-2">
                <input type="radio" name="print-mode" value={id} checked={effective === id} disabled={disabled} onChange={() => setMode(id)} className="accent-ink" />
                <span className="font-semibold">{title}</span>
                {advice.mode === id && fidelity && <span className="rounded-full bg-pearl-mint px-2 py-0.5 text-[11px] font-bold">Recommended</span>}
              </span>
              <span className="pl-6 text-sm text-ink-muted">{disabled && id === "vector" ? (tooLossy ? "The trace differs too much from the original to be used." : "Trace the artwork below to enable this.") : text}</span>
            </label>
          ))}
        </fieldset>
        <p className="text-sm text-ink-muted">{advice.reason}</p>

        <section aria-label="Tracing" className="space-y-4 rounded-2xl bg-paper-white p-4 ring-1 ring-ink/5">
          {!retrace && work.vector ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>A trace is already saved for this artwork: {work.vector.paths} shapes, {work.vector.colors} colours, {work.vector.fidelity.score}% match.</span>
              <button type="button" className={secondaryBtn} onClick={() => setRetrace(true)}>Trace again…</button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kind of artwork">
                {PRESET_ORDER.map((id) => (
                  <button key={id} type="button" role="radio" aria-checked={(preset ?? engine.info?.analysis.suggestedPreset) === id} onClick={() => { setPreset(id); setOver({}); }} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${(preset ?? engine.info?.analysis.suggestedPreset) === id ? "border-ink bg-ink text-paper" : "border-paper-line bg-white hover:border-ink/40"}`} title={PRESETS[id].blurb}>
                    {PRESETS[id].label}
                  </button>
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {SLIDERS.map((s) => (
                  <Slider key={s.key} id={`vs-${s.key}`} label={s.label} value={Number(merged[s.key])} min={s.min} max={s.max} step={s.step} hint={s.hint} onChange={(v) => setOver((o) => ({ ...o, [s.key]: v }))} />
                ))}
              </div>
              {engine.phase === "error" && <Notice tone="error">{engine.error?.message ?? "The picture could not be traced."} <button type="button" className="font-semibold underline" onClick={engine.retry}>Try again</button></Notice>}
              {(engine.phase === "loading" || engine.running) && <Progress message={`Tracing${engine.stage ? ` (${engine.stage})` : ""}…`} />}
            </>
          )}
        </section>

        {current && (
          <section aria-label="Comparison" className="space-y-3">
            <CompareSlider left={current.ref} right={current.render} leftLabel="Original" rightLabel="Vector" />
            <dl className="mx-auto grid max-w-[720px] gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Match</dt><dd className={`font-semibold ${current.fidelity.score >= 88 ? "" : current.fidelity.score >= 75 ? "text-gold-deep" : "text-blush-deep"}`}>{current.fidelity.score}%</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Shapes</dt><dd className="font-semibold">{current.paths}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Colours</dt><dd className="font-semibold">{current.colors}</dd></div>
            </dl>
            {engine.result?.warnings.map((w) => <p key={w} className="text-xs text-ink-muted">{w}</p>)}
          </section>
        )}

        {effective === "vector" && current && (
          <Toggle id="accept-vector" label="I compared the traced version with the original and accept it" hint="Orders will print this vector. Only tick this if the comparison above looks right." checked={accepted || !!(work.vector?.saved && !retrace)} onChange={setAccepted} />
        )}
        <Progress message={saving} error={error} />
      </div>
      <StageFooter onBack={() => ctx.go("prepare")} onNext={() => { setSaving("Saving…"); void save(); }} nextLabel={effective === "vector" ? "Save the vector and continue" : "Use the high-resolution picture"} busy={!!saving} />
    </Card>
  );
}
