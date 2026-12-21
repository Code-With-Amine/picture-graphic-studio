"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, Notice } from "@/components/admin/ui";
import { posterDecal } from "@/lib/print/mockup/decal";
import { computePosterLayout, frameColorHex } from "@/lib/print/poster";
import { DEFAULT_POSTER_CONFIG, DEFAULT_STICKER_CONFIG, FRAME_COLORS, STICKER_LIMITS, type FrameColorId, type PosterConfig, type StickerConfig } from "@/lib/print/types";
import { finishedBox, fitLongest, prepareAtFinishedWidth, savePrepared, stickerInset, stickerKeepout, workingSide } from "../actions";
import { FileKindTag, Progress, Slider, StageFooter, Toggle, checkerCss, drawStickerPreview, secondaryBtn } from "../shared";
import { mmText, type WizardCtx } from "../wizard";

const SWATCHES: Array<{ id: string; label: string; hex: string }> = [
  { id: "white", label: "White", hex: "#ffffff" },
  { id: "cream", label: "Cream", hex: "#f3ead6" },
  { id: "black", label: "Black", hex: "#111111" },
];

const dpiTone = (dpi: number) => (dpi >= 150 ? "text-ink" : dpi >= 72 ? "font-semibold text-gold-deep" : "font-bold text-blush-deep");

export function PrepareStage({ ctx }: { ctx: WizardCtx }) {
  return ctx.kind === "sticker" ? <StickerPrepare ctx={ctx} /> : <PosterPrepare ctx={ctx} />;
}

// ---------------------------------------------------------------------------------------------------------
// Sticker: size, printed border, cut path
// ---------------------------------------------------------------------------------------------------------

function StickerPrepare({ ctx }: { ctx: WizardCtx }) {
  const { work } = ctx;
  const cfg: StickerConfig = ctx.config.sticker ?? DEFAULT_STICKER_CONFIG;
  // the size the admin last reviewed (the finished sticker, border and gap included), not the artwork width inside it
  const [finished, setFinished] = useState(() => ctx.config.reviewedSizeMm?.width || work.widthMm || ctx.variants.find((v) => v.widthMm)?.widthMm || 80);
  const [view, setView] = useState({ artwork: true, border: false, cut: cfg.showCutline, shadow: cfg.previewShadow });
  const [computing, setComputing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const run = useRef(0);
  const first = useRef(!!(work.prep && work.preparedSaved));
  const set = (patch: Partial<StickerConfig>) => ctx.setConfig((c) => ({ ...c, sticker: { ...(c.sticker ?? DEFAULT_STICKER_CONFIG), ...patch } }));

  const source = work.source;
  const input = useMemo(() => {
    if (!source) return null;
    const base = source === "background-removed" ? work.cutout : work.original?.raster;
    return base ? fitLongest(base, workingSide(ctx.settings, ctx.variants.map((v) => v.widthMm))) : null;
  }, [source, work.cutout, work.original, ctx.settings, ctx.variants]);

  const key = JSON.stringify([cfg.borderMm, cfg.borderColor, cfg.cutMarginMm, cfg.bleedMm, cfg.smoothMm, cfg.alphaThreshold, cfg.speckMm2, finished, work.cornerMm, source]);
  useEffect(() => {
    if (!input || !source) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const mine = ++run.current;
    const timer = setTimeout(async () => {
      setComputing(true);
      setError(null);
      try {
        const prep = await prepareAtFinishedWidth(ctx.worker, { source, raster: input, config: cfg, keepoutMm: stickerKeepout(ctx.settings, cfg), cornerMm: work.cornerMm }, finished);
        if (mine !== run.current) return;
        ctx.setWork({ prep, widthMm: finished, preparedSaved: false, galleryStale: true });
      } catch (e) {
        if (mine === run.current) setError((e as Error).message);
      } finally {
        if (mine === run.current) setComputing(false);
      }
    }, 280);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, input]);

  const prep = work.prep;
  useEffect(() => {
    const c = canvas.current;
    const b = box.current;
    if (!c || !b || !prep) return;
    drawStickerPreview(c, b.clientWidth, b.clientHeight, prep.artwork, prep.outlines, { borderColor: cfg.borderColor, showArtworkBoundary: view.artwork, showBorder: view.border, showCutline: view.cut, showShadow: view.shadow, cutlineColor: ctx.settings.cutline.rgb });
  }, [prep, cfg.borderColor, view, ctx.settings.cutline.rgb]);

  const dpi = prep ? Math.round(prep.artwork.width / (prep.widthMm / 25.4)) : 0;
  const fb = prep ? finishedBox(prep.outlines) : null;

  async function saveAndGo() {
    setError(null);
    try {
      ctx.setConfig((c) => ({ ...c, sticker: cfg, source: source ?? undefined }));
      await savePrepared({ ...ctx, config: { ...ctx.config, sticker: cfg } }, setSaving);
      ctx.go("vectorize");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  }

  if (!source || !input) return <Notice tone="warn">Choose how the sticker should be shaped first.</Notice>;

  return (
    <Card title="Size, border and cut path" description="The printed border, the artwork edge and the cutter's path are three separate things. The preview is drawn to scale.">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          <div ref={box} className={`${checkerCss} relative aspect-[4/3] w-full overflow-hidden rounded-2xl ring-1 ring-ink/10`}>
            <canvas ref={canvas} role="img" aria-label="The sticker to scale, with its border and cut path" className="size-full" />
            {computing && <span className="absolute right-3 top-3 rounded-full bg-ink/80 px-3 py-1 text-xs font-semibold text-paper">Updating…</span>}
            {!prep && !error && <span className="absolute inset-0 grid place-items-center text-sm text-ink-muted">Preparing the sticker…</span>}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Toggle id="v-art" label="Artwork edge" hint="Blue dashes" checked={view.artwork} onChange={(v) => setView({ ...view, artwork: v })} />
            <Toggle id="v-border" label="Border edge" hint="Gold dashes" checked={view.border} onChange={(v) => setView({ ...view, border: v })} />
            <Toggle id="v-cut" label="Cut path" hint="The production cut line" checked={view.cut} onChange={(v) => { setView({ ...view, cut: v }); set({ showCutline: v }); }} />
            <Toggle id="v-shadow" label="Soft shadow" hint="Preview only. Never printed." checked={view.shadow} onChange={(v) => { setView({ ...view, shadow: v }); set({ previewShadow: v }); }} />
          </div>
          {prep && fb && (
            <dl className="grid gap-x-6 gap-y-1.5 rounded-2xl bg-paper-white p-4 text-sm ring-1 ring-ink/5 sm:grid-cols-2">
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Finished sticker</dt><dd className="font-semibold">{mmText(fb.w)} × {mmText(fb.h)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Artwork</dt><dd className="font-semibold">{mmText(prep.widthMm)} × {mmText(prep.heightMm)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Picture resolution</dt><dd className={dpiTone(dpi)}>{dpi} dpi{dpi < 150 ? (dpi < 72 ? " · too low" : " · may look soft") : ""}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink-muted">Cut path</dt><dd className="font-semibold">{prep.outlines.stats.pieces} {prep.outlines.stats.pieces === 1 ? "piece" : "pieces"} · {prep.outlines.stats.cutNodes} points · {Math.round(prep.outlines.stats.cutLengthMm)} mm long</dd></div>
              <div className="flex justify-between gap-3 sm:col-span-2"><dt className="text-ink-muted">Cut path accuracy</dt><dd className="font-semibold">within {prep.outlines.stats.cutFitMm.toFixed(2)} mm of the ideal outline</dd></div>
            </dl>
          )}
          {prep?.notes.map((n) => <p key={n} className="text-xs text-ink-muted">{n}</p>)}
        </div>

        <div className="space-y-5">
          <div>
            <label htmlFor="finished" className="text-sm font-semibold">Finished sticker width</label>
            <div className="mt-1.5 flex items-center gap-2">
              <input id="finished" type="number" inputMode="decimal" min={10} max={500} step={1} value={finished} onChange={(e) => setFinished(Math.min(500, Math.max(10, Number(e.target.value) || 10)))} className="h-10 w-24 rounded-xl border border-paper-line bg-white px-3 text-sm" />
              <span className="text-sm text-ink-muted">mm, border included</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ctx.variants.filter((v) => v.widthMm).map((v) => (
                <button key={v.sizeLabel} type="button" onClick={() => setFinished(v.widthMm!)} className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${finished === v.widthMm ? "border-ink bg-ink text-paper" : "border-paper-line bg-paper-white hover:border-ink/40"}`}>
                  {v.sizeLabel || mmText(v.widthMm!)}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">This is the reference size you review. An order scales the sticker to whatever size the customer picks.</p>
          </div>

          <Slider id="border" label="Printed border" value={cfg.borderMm} min={STICKER_LIMITS.borderMm[0]} max={STICKER_LIMITS.borderMm[1]} step={0.5} unit=" mm" hint="The coloured edge around the artwork. 0 = none." onChange={(v) => set({ borderMm: v })} />
          <fieldset>
            <legend className="text-sm font-semibold">Border colour</legend>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {SWATCHES.map((s) => (
                <button key={s.id} type="button" aria-label={s.label} aria-pressed={cfg.borderColor.toLowerCase() === s.hex} onClick={() => set({ borderColor: s.hex })} className={`size-8 rounded-full ring-2 transition ${cfg.borderColor.toLowerCase() === s.hex ? "ring-ink" : "ring-ink/15"}`} style={{ background: s.hex }} />
              ))}
              <label className="flex items-center gap-2 text-sm text-ink-muted">
                <input type="color" value={cfg.borderColor} onChange={(e) => set({ borderColor: e.target.value })} aria-label="Custom border colour" className="size-8 cursor-pointer rounded-full border-0 bg-transparent p-0" />
                Custom
              </label>
            </div>
          </fieldset>
          <Slider id="margin" label="Gap to the cut path" value={cfg.cutMarginMm} min={STICKER_LIMITS.cutMarginMm[0]} max={STICKER_LIMITS.cutMarginMm[1]} step={0.1} unit=" mm" hint="Extra space between the border's edge and the cutter's path, printed in the border colour so the cut never lands on bare material." onChange={(v) => set({ cutMarginMm: v })} />
          <Slider id="smooth" label="Cut path smoothing" value={cfg.smoothMm} min={STICKER_LIMITS.smoothMm[0]} max={STICKER_LIMITS.smoothMm[1]} step={0.5} unit=" mm" hint="Rounds sharp inside corners and bridges narrow gaps, so the cutter can follow the path." onChange={(v) => set({ smoothMm: v })} />
          <Slider id="bleed" label="Bleed" value={cfg.bleedMm} min={STICKER_LIMITS.bleedMm[0]} max={STICKER_LIMITS.bleedMm[1]} step={0.1} unit=" mm" hint="The border colour keeps going this far beyond the cut path, to absorb cutting tolerance." onChange={(v) => set({ bleedMm: v })} />
          <details className="rounded-2xl bg-paper-white p-3 ring-1 ring-ink/5">
            <summary className="cursor-pointer text-sm font-semibold">Advanced</summary>
            <div className="mt-3">
              <Slider id="alpha" label="Transparency threshold" value={cfg.alphaThreshold} min={STICKER_LIMITS.alphaThreshold[0]} max={STICKER_LIMITS.alphaThreshold[1]} step={1} hint="Pixels at least this opaque count as artwork. Lower values include faint edges and glows." onChange={(v) => set({ alphaThreshold: v })} />
            </div>
          </details>
          <button type="button" onClick={() => { set({ ...DEFAULT_STICKER_CONFIG }); setFinished(ctx.variants.find((v) => v.widthMm)?.widthMm ?? 80); }} className={secondaryBtn}>Reset to defaults</button>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        <Progress message={saving} error={error} />
        {stickerInset(cfg) > finished * 0.5 && <Notice tone="warn">The border and gap take up more than half of the sticker&rsquo;s width. Check the size or reduce the border.</Notice>}
      </div>
      <StageFooter
        onBack={() => ctx.go("detect")}
        onNext={() => void saveAndGo()}
        nextLabel="Save and continue"
        nextDisabled={!prep || computing}
        busy={!!saving}
        note={<span className="inline-flex items-center gap-2"><FileKindTag kind="prepared" /> saved when you continue</span>}
      />
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Poster: size, frame
// ---------------------------------------------------------------------------------------------------------

function PosterPrepare({ ctx }: { ctx: WizardCtx }) {
  const { work } = ctx;
  const cfg: PosterConfig = ctx.config.poster ?? DEFAULT_POSTER_CONFIG;
  const raster = work.posterRaster;
  // a new version made from an approved one starts at the size that was approved, not at a default
  const previous = ctx.config.reviewedSizeMm;
  const [w, setW] = useState(work.widthMm || previous?.width || 297);
  const [h, setH] = useState(work.heightMm || previous?.height || 420);
  const [mode, setMode] = useState<"print" | "mockup">("print");
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const setPoster = (patch: Partial<PosterConfig>) => ctx.setConfig((c) => ({ ...c, poster: { ...(c.poster ?? DEFAULT_POSTER_CONFIG), ...patch } }));
  const setFrame = (patch: Partial<PosterConfig["frame"]>) => setPoster({ frame: { ...cfg.frame, ...patch } });

  const printCfg: PosterConfig = { ...cfg, frame: { ...cfg.frame, enabled: cfg.frame.enabled && cfg.frame.printed } };
  const layout = raster ? computePosterLayout(raster.width / raster.height, w, h, printCfg) : null;
  const dpiAt = (tw: number, th: number) => (raster ? Math.round(raster.width / (computePosterLayout(raster.width / raster.height, tw, th, printCfg).art.w / 25.4)) : 0);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !raster) return;
    const d = posterDecal({ art: raster.width * raster.height > 4e6 ? fitLongest(raster, 1600) : raster, config: mode === "print" ? printCfg : cfg, trimWidthMm: w, trimHeightMm: h, pxPerMm: Math.min(4, 900 / Math.max(w, h)) });
    c.width = d.canvas.width;
    c.height = d.canvas.height;
    c.getContext("2d")!.drawImage(d.canvas, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raster, w, h, mode, JSON.stringify(cfg)]);

  useEffect(() => {
    ctx.setWork((x) => (x.widthMm === w && x.heightMm === h ? {} : { widthMm: w, heightMm: h, preparedSaved: false, galleryStale: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h]);

  const colorHex = frameColorHex(cfg.frame);
  async function saveAndGo() {
    setError(null);
    try {
      await savePrepared({ ...ctx, config: { ...ctx.config, poster: cfg }, work: { ...ctx.work, widthMm: w, heightMm: h } }, setSaving);
      ctx.go("vectorize");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  }

  if (!raster) return <Notice tone="warn">Upload the poster artwork first.</Notice>;
  const sizes = ctx.variants.filter((v) => v.widthMm && v.heightMm);

  return (
    <Card title="Poster size and frame" description="Choose the print size, then decide whether a frame is part of what gets printed.">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          <div role="tablist" aria-label="Preview" className="inline-flex rounded-full border border-ink/15 bg-paper-white p-1">
            {([["print", "What gets printed"], ["mockup", "With the mockup frame"]] as const).map(([id, label]) => (
              <button key={id} role="tab" type="button" aria-selected={mode === id} onClick={() => setMode(id)} className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${mode === id ? "bg-ink text-paper" : "hover:bg-ink/6"}`}>{label}</button>
            ))}
          </div>
          <div className="grid min-h-[320px] place-items-center rounded-2xl bg-paper-deep p-6 ring-1 ring-ink/10">
            <canvas ref={canvas} role="img" aria-label="The poster to scale" className="max-h-[520px] max-w-full shadow-xl ring-1 ring-ink/10" />
          </div>
          <p className="text-xs text-ink-muted">
            {mode === "print" ? (cfg.frame.enabled && cfg.frame.printed ? "The frame shown here is printed as part of the poster." : "Exactly what the printer receives: the artwork on white, without any frame.") : cfg.frame.enabled ? "The frame is shown in mockups only. It is not part of the print file unless you tick “Print the frame”." : "No frame is configured."}
          </p>
          {layout?.warnings.map((x) => <Notice key={x} tone="warn">{x}</Notice>)}
          <div className="overflow-x-auto rounded-2xl bg-paper-white ring-1 ring-ink/5">
            <table className="w-full text-left text-sm">
              <caption className="px-4 pt-3 text-left text-sm font-semibold">Picture resolution at each size you sell</caption>
              <thead className="text-xs text-ink-muted"><tr><th className="px-4 py-2">Size</th><th className="px-4 py-2">Print size</th><th className="px-4 py-2">Resolution</th></tr></thead>
              <tbody>
                {[...sizes.map((v) => ({ label: v.sizeLabel, w: v.widthMm!, h: v.heightMm! })), { label: "Selected", w, h }].map((s, i) => (
                  <tr key={`${s.label}-${i}`} className="border-t border-paper-line">
                    <td className="px-4 py-2">{s.label || "—"}</td>
                    <td className="px-4 py-2">{s.w} × {s.h} mm</td>
                    <td className={`px-4 py-2 ${dpiTone(dpiAt(s.w, s.h))}`}>{dpiAt(s.w, s.h)} dpi{dpiAt(s.w, s.h) < 72 ? " · too low to print" : dpiAt(s.w, s.h) < 150 ? " · may look soft" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-5">
          <fieldset>
            <legend className="text-sm font-semibold">Print size</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {sizes.map((v) => (
                <button key={v.sizeLabel} type="button" onClick={() => { setW(v.widthMm!); setH(v.heightMm!); }} className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${w === v.widthMm && h === v.heightMm ? "border-ink bg-ink text-paper" : "border-paper-line bg-paper-white hover:border-ink/40"}`}>{v.sizeLabel || `${v.widthMm}×${v.heightMm}`}</button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input aria-label="Width in millimetres" type="number" min={50} max={5000} value={w} onChange={(e) => setW(Math.min(5000, Math.max(50, Number(e.target.value) || 50)))} className="h-10 w-24 rounded-xl border border-paper-line bg-white px-3 text-sm" />
              <span className="text-ink-muted">×</span>
              <input aria-label="Height in millimetres" type="number" min={50} max={5000} value={h} onChange={(e) => setH(Math.min(5000, Math.max(50, Number(e.target.value) || 50)))} className="h-10 w-24 rounded-xl border border-paper-line bg-white px-3 text-sm" />
              <span className="text-sm text-ink-muted">mm</span>
              <button type="button" onClick={() => { setW(h); setH(w); }} className={secondaryBtn} aria-label="Swap width and height">⇄</button>
            </div>
          </fieldset>

          <Toggle id="frame-on" label="Add a frame around the artwork" hint="A border of colour inside the poster's edge. The artwork keeps its proportions." checked={cfg.frame.enabled} onChange={(v) => setFrame({ enabled: v })} />
          {cfg.frame.enabled && (
            <div className="space-y-4 rounded-2xl bg-paper-white p-4 ring-1 ring-ink/5">
              <fieldset>
                <legend className="text-sm font-semibold">Frame colour</legend>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {(Object.keys(FRAME_COLORS) as Array<Exclude<FrameColorId, "custom">>).map((id) => (
                    <button key={id} type="button" aria-label={FRAME_COLORS[id].label} aria-pressed={cfg.frame.colorId === id} onClick={() => setFrame({ colorId: id, color: FRAME_COLORS[id].hex })} className={`size-8 rounded-full ring-2 transition ${cfg.frame.colorId === id ? "ring-ink" : "ring-ink/15"}`} style={{ background: FRAME_COLORS[id].hex }} />
                  ))}
                  <label className="flex items-center gap-2 text-sm text-ink-muted">
                    <input type="color" value={colorHex} onChange={(e) => setFrame({ colorId: "custom", color: e.target.value })} aria-label="Custom frame colour" className="size-8 cursor-pointer rounded-full border-0 bg-transparent p-0" />
                    Custom
                  </label>
                </div>
              </fieldset>
              <div>
                <div className="mb-2 inline-flex rounded-full border border-ink/15 bg-white p-1" role="radiogroup" aria-label="Thickness unit">
                  {(["percent", "mm"] as const).map((m) => (
                    <button key={m} type="button" role="radio" aria-checked={cfg.frame.thicknessMode === m} onClick={() => setFrame({ thicknessMode: m, thickness: m === "percent" ? 5 : 15 })} className={`rounded-full px-3 py-1 text-xs font-semibold ${cfg.frame.thicknessMode === m ? "bg-ink text-paper" : ""}`}>{m === "percent" ? "% of the short side" : "Millimetres"}</button>
                  ))}
                </div>
                <Slider id="thick" label="Frame thickness" value={cfg.frame.thickness} min={0} max={cfg.frame.thicknessMode === "percent" ? 20 : 80} step={cfg.frame.thicknessMode === "percent" ? 0.5 : 1} unit={cfg.frame.thicknessMode === "percent" ? " %" : " mm"} onChange={(v) => setFrame({ thickness: v })} />
              </div>
              <fieldset>
                <legend className="text-sm font-semibold">Artwork fit</legend>
                <div className="mt-1.5 space-y-1.5 text-sm">
                  {([["contain", "Show all of the artwork (bands may appear)"], ["cover", "Fill the area (edges may be trimmed)"]] as const).map(([id, label]) => (
                    <label key={id} className="flex items-center gap-2"><input type="radio" name="fit" checked={cfg.frame.fit === id} onChange={() => setFrame({ fit: id })} className="accent-ink" />{label}</label>
                  ))}
                </div>
              </fieldset>
              <Toggle id="frame-printed" label="Print the frame" hint={cfg.frame.printed ? "The frame is part of the print file." : "Not ticked: the frame appears in mockups only. The print file has no frame."} checked={cfg.frame.printed} onChange={(v) => setFrame({ printed: v })} />
            </div>
          )}
          <Slider id="pbleed" label="Bleed" value={cfg.bleedMm} min={0} max={10} step={0.5} unit=" mm" hint="Extra picture beyond the trim edge, for printers that cut the paper themselves. 0 prints exactly the poster size." onChange={(v) => setPoster({ bleedMm: v })} />
        </div>
      </div>
      <div className="mt-5"><Progress message={saving} error={error} /></div>
      <StageFooter onBack={() => ctx.go("upload")} onNext={() => void saveAndGo()} nextLabel="Save and continue" nextDisabled={!layout} busy={!!saving} note={<span className="inline-flex items-center gap-2"><FileKindTag kind="prepared" /> saved when you continue</span>} />
    </Card>
  );
}
