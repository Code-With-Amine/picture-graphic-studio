"use client";

import { useEffect, useRef, useState } from "react";
import { HINT_ERASE, HINT_KEEP } from "@/lib/print/matte";
import { rasterToCanvas } from "@/lib/print/mockup/decal";
import type { Raster } from "@/lib/print/types";
import { Slider, checkerCss, secondaryBtn } from "../shared";

const VIEW = 860;

/** Paints a disc of `value` into the hint plane (one byte per picture pixel). */
function disc(plane: Uint8Array, w: number, h: number, cx: number, cy: number, r: number, value: number) {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  const r2 = r * r;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) plane[y * w + x] = value;
}

/**
 * Lets the administrator mark what the automatic cut-out got wrong: "keep" strokes protect parts of the
 * subject, "erase" strokes remove leftover background. The marks go back to the cut-out engine as hints.
 */
export function BackgroundEditor({ original, cutout, busy, onApply }: { original: Raster; cutout: Raster; busy: boolean; onApply: (hints: Uint8Array) => void }) {
  const view = useRef<HTMLCanvasElement>(null);
  const marks = useRef<HTMLCanvasElement>(null);
  const hints = useRef<Uint8Array>(new Uint8Array(original.width * original.height));
  const last = useRef<{ x: number; y: number } | null>(null);
  const [tool, setTool] = useState<"keep" | "erase">("keep");
  const [brush, setBrush] = useState(26);
  const [strokes, setStrokes] = useState(0);
  const k = Math.min(1, VIEW / Math.max(original.width, original.height));
  const vw = Math.max(1, Math.round(original.width * k));
  const vh = Math.max(1, Math.round(original.height * k));

  // the cut-out as it stands: kept pixels in full colour, removed pixels as a faint ghost of the original
  useEffect(() => {
    const c = view.current;
    if (!c) return;
    c.width = vw;
    c.height = vh;
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.clearRect(0, 0, vw, vh);
    g.globalAlpha = 0.28;
    g.drawImage(rasterToCanvas(original), 0, 0, vw, vh);
    g.globalAlpha = 1;
    g.drawImage(rasterToCanvas(cutout), 0, 0, vw, vh);
  }, [original, cutout, vw, vh]);

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * vw, y: ((e.clientY - r.top) / r.height) * vh };
  };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const g = marks.current!.getContext("2d")!;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = brush;
    g.strokeStyle = tool === "keep" ? "rgba(30,170,90,0.55)" : "rgba(225,60,50,0.55)";
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    const value = tool === "keep" ? HINT_KEEP : HINT_ERASE;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / Math.max(1, brush / 3)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      disc(hints.current, original.width, original.height, ((a.x + (b.x - a.x) * t) / vw) * original.width, ((a.y + (b.y - a.y) * t) / vh) * original.height, (brush / 2 / vw) * original.width, value);
    }
  };
  const clear = () => {
    hints.current.fill(0);
    marks.current?.getContext("2d")?.clearRect(0, 0, vw, vh);
    setStrokes(0);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">
        Paint over what the cut-out got wrong. <strong className="text-ink">Keep</strong> (green) protects parts of the subject that were cut away; <strong className="text-ink">Erase</strong> (red) removes leftover background. Faint areas are what has been removed.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Brush" className="inline-flex rounded-full border border-ink/15 bg-paper-white p-1">
          {(["keep", "erase"] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tool === t} onClick={() => setTool(t)} className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${tool === t ? (t === "keep" ? "bg-[#1eaa5a] text-white" : "bg-blush-deep text-white") : "hover:bg-ink/6"}`}>
              {t === "keep" ? "Keep" : "Erase"}
            </button>
          ))}
        </div>
        <div className="w-56"><Slider id="brush" label="Brush size" value={brush} min={6} max={90} step={2} onChange={setBrush} /></div>
        <button type="button" onClick={clear} disabled={!strokes} className={secondaryBtn}>Clear marks</button>
      </div>
      <div className={`${checkerCss} relative mx-auto touch-none overflow-hidden rounded-xl`} style={{ width: "100%", maxWidth: vw, aspectRatio: `${vw} / ${vh}` }}>
        <canvas ref={view} className="absolute inset-0 size-full" role="img" aria-label="The cut-out so far" />
        <canvas
          ref={marks}
          width={vw}
          height={vh}
          aria-label="Painting area: draw on the picture to mark what to keep or erase"
          className="absolute inset-0 size-full cursor-crosshair"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); last.current = p; stroke(p, p); setStrokes((n) => n + 1); }}
          onPointerMove={(e) => { if (!last.current) return; const p = at(e); stroke(last.current, p); last.current = p; }}
          onPointerUp={() => { last.current = null; }}
          onPointerCancel={() => { last.current = null; }}
        />
      </div>
      <button type="button" disabled={!strokes || busy} onClick={() => onApply(hints.current.slice())} className="inline-flex h-10 items-center justify-center rounded-full bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50">
        {busy ? "Working…" : "Apply my marks"}
      </button>
    </div>
  );
}
