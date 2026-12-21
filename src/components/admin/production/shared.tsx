"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Poly } from "@/lib/print/polygon";
import type { StickerOutlines } from "@/lib/print/sticker";
import type { Raster } from "@/lib/print/types";
import { rasterToCanvas } from "@/lib/print/mockup/decal";

/** What the five kinds of file in a version are called everywhere on screen. */
export const FILE_KINDS = {
  original: { label: "Original", hint: "Exactly what was uploaded. Never changed." },
  prepared: { label: "Prepared", hint: "The production picture after cleaning and cropping." },
  vector: { label: "Vectorised", hint: "The traced version, if you chose vector printing." },
  mockup: { label: "Mockups", hint: "Presentation pictures. Never used for printing." },
  pdf: { label: "Print PDF", hint: "What goes to the printer, made when an order arrives." },
} as const;

export function FileKindTag({ kind }: { kind: keyof typeof FILE_KINDS }) {
  const tones: Record<keyof typeof FILE_KINDS, string> = {
    original: "bg-paper-deep text-ink-soft",
    prepared: "bg-sky-soft text-sky-deep",
    vector: "bg-pearl-lilac text-ink",
    mockup: "bg-pearl-mint text-ink",
    pdf: "bg-gold-soft text-gold-deep",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${tones[kind]}`}>{FILE_KINDS[kind].label}</span>;
}

export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-paper">{n}</span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">{title}</h3>
        <div className="mt-2 space-y-3 text-sm leading-relaxed text-ink-muted">{children}</div>
      </div>
    </div>
  );
}

export function Progress({ message, error }: { message: string | null; error?: string | null }) {
  if (error) return <p role="alert" className="rounded-2xl bg-blush/30 px-4 py-3 text-sm font-medium">{error}</p>;
  if (!message) return null;
  return (
    <p role="status" className="flex items-center gap-2.5 rounded-2xl bg-sky/15 px-4 py-3 text-sm font-medium">
      <span className="size-3.5 animate-spin rounded-full border-2 border-sky-deep border-t-transparent motion-reduce:animate-none" aria-hidden="true" />
      {message}
    </p>
  );
}

export function Slider({ id, label, value, min, max, step, unit, hint, onChange, disabled }: { id: string; label: string; value: number; min: number; max: number; step: number; unit?: string; hint?: string; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <output htmlFor={id} className="text-sm tabular-nums text-ink-muted">
          {Number.isInteger(step) ? value : value.toFixed(step < 0.1 ? 2 : 1)}
          {unit}
        </output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="mt-1.5 w-full accent-ink" aria-describedby={hint ? `${id}-hint` : undefined} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs leading-relaxed text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Toggle({ id, label, hint, checked, onChange, disabled }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4 accent-ink" aria-describedby={hint ? `${id}-hint` : undefined} />
      <div>
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="mt-0.5 text-xs leading-relaxed text-ink-muted">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

export const checkerCss = "bg-[length:16px_16px] bg-[linear-gradient(45deg,#e7e2d6_25%,transparent_25%,transparent_75%,#e7e2d6_75%),linear-gradient(45deg,#e7e2d6_25%,#f7f4ec_25%,#f7f4ec_75%,#e7e2d6_75%)] [background-position:0_0,8px_8px]";

/** A picture on a transparency checkerboard. */
export function RasterView({ raster, className = "", label, maxPx = 900 }: { raster: Raster | null; className?: string; label: string; maxPx?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !raster) return;
    const k = Math.min(1, maxPx / Math.max(raster.width, raster.height));
    c.width = Math.max(1, Math.round(raster.width * k));
    c.height = Math.max(1, Math.round(raster.height * k));
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(rasterToCanvas(raster), 0, 0, c.width, c.height);
  }, [raster, maxPx]);
  return <canvas ref={ref} role="img" aria-label={label} className={`${checkerCss} h-auto max-w-full rounded-xl ${className}`} />;
}

const polyPath = (g: CanvasRenderingContext2D, polys: Poly[]) => {
  g.beginPath();
  for (const poly of polys) {
    poly.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.closePath();
  }
};

export interface StickerPreviewOptions {
  borderColor: string;
  showArtworkBoundary: boolean;
  showBorder: boolean;
  showCutline: boolean;
  /** A soft shadow under the sticker. Preview only: it is drawn here and nowhere else. */
  showShadow: boolean;
  cutlineColor: string;
}

/**
 * Draws a sticker the way it will be made: the printed border colour out to the cut path, the artwork on
 * top, and (when asked) the artwork boundary, the printed border's edge and the production cut path as
 * three separate lines. Everything is in millimetres, so the picture is to scale.
 */
export function drawStickerPreview(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number, artwork: Raster, outlines: StickerOutlines, o: StickerPreviewOptions) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  const g = canvas.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  const b = outlines.bounds;
  const pad = 6;
  const bw = b.maxX - b.minX + 2 * pad;
  const bh = b.maxY - b.minY + 2 * pad;
  const k = Math.min(canvas.width / bw, canvas.height / bh);
  const ox = (canvas.width - bw * k) / 2 - (b.minX - pad) * k;
  const oy = (canvas.height - bh * k) / 2 - (b.minY - pad) * k;
  g.setTransform(k, 0, 0, k, ox, oy);
  g.imageSmoothingQuality = "high";

  if (o.showShadow) {
    g.save();
    g.filter = `blur(${Math.max(1, 1.2 * k)}px)`;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.translate(ox + 0.9 * k, oy + 1.4 * k);
    g.scale(k, k);
    g.fillStyle = "rgba(20,18,14,0.38)";
    polyPath(g, outlines.cutlineFlat);
    g.fill("nonzero");
    g.restore();
  }

  g.save();
  polyPath(g, outlines.cutlineFlat);
  g.clip("nonzero");
  g.fillStyle = o.borderColor;
  g.fillRect(b.minX - 1, b.minY - 1, b.maxX - b.minX + 2, b.maxY - b.minY + 2);
  g.drawImage(rasterToCanvas(artwork), 0, 0, outlines.widthMm, outlines.heightMm);
  g.restore();

  const line = (polys: Poly[], color: string, widthPx: number, dash: number[] = []) => {
    g.save();
    g.setLineDash(dash.map((d) => d / k));
    g.lineWidth = widthPx / k;
    g.strokeStyle = color;
    g.lineJoin = "round";
    polyPath(g, polys);
    g.stroke();
    g.restore();
  };
  if (o.showArtworkBoundary) line(outlines.artwork, "#3f5fa6", 1.4 * (dpr / 1), [4, 3]);
  if (o.showBorder && outlines.border.length) line(outlines.border, "#b8860b", 1.2 * dpr, [2, 2]);
  if (o.showCutline) line(outlines.cutlineFlat, o.cutlineColor, 1.8 * dpr);
}

export function StageFooter({ onBack, onNext, nextLabel = "Continue", nextDisabled, busy, note }: { onBack?: () => void; onNext?: () => void; nextLabel?: string; nextDisabled?: boolean; busy?: boolean; note?: ReactNode }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-paper-line pt-5">
      <div>
        {onBack && (
          <button type="button" onClick={onBack} className="rounded-full px-4 py-2.5 text-sm font-semibold hover:bg-ink/6">
            Back
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {note && <span className="text-sm text-ink-muted">{note}</span>}
        {onNext && (
          <button type="button" onClick={onNext} disabled={nextDisabled || busy} className="inline-flex h-11 items-center justify-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50">
            {busy ? "Working…" : nextLabel}
          </button>
        )}
      </div>
    </div>
  );
}

export const secondaryBtn = "inline-flex h-10 items-center justify-center rounded-full border border-ink/15 bg-paper-white px-4 text-sm font-semibold transition hover:border-ink/35 hover:bg-white disabled:pointer-events-none disabled:opacity-50";

/** Compares two pictures of the same size with a draggable divider. */
export function CompareSlider({ left, right, leftLabel, rightLabel, className = "" }: { left: Raster; right: Raster; leftLabel: string; rightLabel: string; className?: string }) {
  const a = useRef<HTMLCanvasElement>(null);
  const b = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState(50);
  useEffect(() => {
    for (const [c, r] of [[a.current, left], [b.current, right]] as const) {
      if (!c) continue;
      c.width = r.width;
      c.height = r.height;
      c.getContext("2d")!.drawImage(rasterToCanvas(r), 0, 0);
    }
  }, [left, right]);
  return (
    <div className={className}>
      <div className={`${checkerCss} relative mx-auto w-full overflow-hidden rounded-xl`} style={{ aspectRatio: `${left.width} / ${left.height}`, maxWidth: 720 }}>
        <canvas ref={a} role="img" aria-label={leftLabel} className="absolute inset-0 size-full" />
        <canvas ref={b} role="img" aria-label={rightLabel} className="absolute inset-0 size-full" style={{ clipPath: `inset(0 0 0 ${at}%)` }} />
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-ink/70 shadow" style={{ left: `${at}%` }} />
        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-ink/75 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-paper">{leftLabel}</span>
        <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-ink/75 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-paper">{rightLabel}</span>
      </div>
      <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={`Slide between ${leftLabel} and ${rightLabel}`} className="mx-auto mt-3 block w-full accent-ink" style={{ maxWidth: 720 }} />
    </div>
  );
}

/** A small to-scale picture of a prepared sticker (artwork, printed border and cut path). */
export function StickerCanvas({ prep, borderColor, cutlineColor, className = "" }: { prep: { artwork: Raster; outlines: StickerOutlines }; borderColor: string; cutlineColor: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!box.current || !canvas.current) return;
    drawStickerPreview(canvas.current, box.current.clientWidth, box.current.clientHeight, prep.artwork, prep.outlines, { borderColor, showArtworkBoundary: false, showBorder: false, showCutline: true, showShadow: false, cutlineColor });
  }, [prep, borderColor, cutlineColor]);
  return (
    <div ref={box} className={`${checkerCss} aspect-[4/3] w-full overflow-hidden rounded-xl ${className}`}>
      <canvas ref={canvas} role="img" aria-label="The prepared sticker with its cut path" className="size-full" />
    </div>
  );
}
