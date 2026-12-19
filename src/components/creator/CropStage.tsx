"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MIN_CROP, fitAspect, isFullImage, type CropRect } from "@/lib/creator/crop";
import { useElementSize } from "@/lib/creator/hooks";
import { Button, cx } from "./ui";

type Handle = "move" | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const ASPECTS: { id: string; label: string; ratio: number | "original" | null }[] = [
  { id: "free", label: "Free", ratio: null },
  { id: "original", label: "Original", ratio: "original" },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "2:3", label: "2:3", ratio: 2 / 3 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
];

const CURSOR: Record<Handle, string> = { move: "move", nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Draws a crop rectangle over the original picture. Everything is in the picture's own pixels. */
export function CropStage({ url, src, initial, onApply, onCancel, onClear, busy }: { url: string; src: { w: number; h: number }; initial: CropRect | null; onApply: (r: CropRect) => void; onCancel: () => void; onClear: () => void; busy: boolean }) {
  const [ref, box, el] = useElementSize<HTMLDivElement>();
  const [rect, setRect] = useState<CropRect>(() => initial ?? { x: 0, y: 0, w: src.w, h: src.h });
  const [aspectId, setAspectId] = useState("free");
  const lock = useMemo(() => {
    const a = ASPECTS.find((x) => x.id === aspectId)?.ratio ?? null;
    return a === "original" ? src.w / src.h : a;
  }, [aspectId, src.w, src.h]);
  const drag = useRef<{ handle: Handle; px: number; py: number; rect: CropRect } | null>(null);

  const pad = 40;
  const k = Math.max(0.0001, Math.min((box.width - pad * 2) / src.w, (box.height - pad * 2 - 56) / src.h));
  const left = (box.width - src.w * k) / 2;
  const top = (box.height - 56 - src.h * k) / 2 + 8;

  function toSrc(e: { clientX: number; clientY: number }) {
    const r = el!.getBoundingClientRect();
    return { x: (e.clientX - r.left - left) / k, y: (e.clientY - r.top - top) / k };
  }

  function pickAspect(id: string) {
    setAspectId(id);
    const a = ASPECTS.find((x) => x.id === id)?.ratio ?? null;
    if (a !== null) setRect(fitAspect(src.w, src.h, a === "original" ? src.w / src.h : a));
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || !el) return;
    const p = toSrc(e);
    const dx = p.x - d.px;
    const dy = p.y - d.py;
    const r0 = d.rect;
    if (d.handle === "move") {
      setRect({ ...r0, x: clamp(r0.x + dx, 0, src.w - r0.w), y: clamp(r0.y + dy, 0, src.h - r0.h) });
      return;
    }
    let l = r0.x;
    let t = r0.y;
    let r = r0.x + r0.w;
    let b = r0.y + r0.h;
    const h = d.handle;
    if (h.includes("w")) l = clamp(r0.x + dx, 0, r - MIN_CROP);
    if (h.includes("e")) r = clamp(r + dx, l + MIN_CROP, src.w);
    if (h.includes("n")) t = clamp(r0.y + dy, 0, b - MIN_CROP);
    if (h.includes("s")) b = clamp(b + dy, t + MIN_CROP, src.h);
    if (lock && h.length === 2) {
      // keep the shape: width leads, height follows from the opposite corner
      let w = r - l;
      let hh = w / lock;
      const room = h.includes("n") ? b : src.h - t;
      if (hh > room) {
        hh = room;
        w = hh * lock;
      }
      if (h.includes("w")) l = r - w;
      else r = l + w;
      if (h.includes("n")) t = b - hh;
      else b = t + hh;
    }
    setRect({ x: l, y: t, w: r - l, h: b - t });
  }

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter" && !busy) onApply(rect);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [rect, busy, onApply, onCancel]);

  const dr = { x: left + rect.x * k, y: top + rect.y * k, w: rect.w * k, h: rect.h * k };
  const full = isFullImage(rect, src.w, src.h);
  const corners: Handle[] = ["nw", "ne", "se", "sw"];
  const edges: Handle[] = lock ? [] : ["n", "e", "s", "w"];
  const pos = (h: Handle): React.CSSProperties => ({
    left: h.includes("w") ? 0 : h.includes("e") ? "100%" : "50%",
    top: h.includes("n") ? 0 : h.includes("s") ? "100%" : "50%",
    cursor: CURSOR[h],
  });
  function startDrag(h: Handle, e: React.PointerEvent) {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = toSrc(e);
    drag.current = { handle: h, px: p.x, py: p.y, rect };
  }

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col bg-cs-sunken">
      <div ref={ref} className="cs-stage relative min-h-0 flex-1 touch-none select-none overflow-hidden" onPointerMove={onMove} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
        {box.width > 0 && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="Picture to crop" draggable={false} className="cs-board absolute max-w-none" style={{ left, top, width: src.w * k, height: src.h * k, imageRendering: k > 2.5 ? "pixelated" : "auto" }} />
            {/* dim everything outside the crop */}
            <div className="pointer-events-none absolute bg-black/60" style={{ left, top, width: src.w * k, height: dr.y - top }} />
            <div className="pointer-events-none absolute bg-black/60" style={{ left, top: dr.y + dr.h, width: src.w * k, height: top + src.h * k - dr.y - dr.h }} />
            <div className="pointer-events-none absolute bg-black/60" style={{ left, top: dr.y, width: dr.x - left, height: dr.h }} />
            <div className="pointer-events-none absolute bg-black/60" style={{ left: dr.x + dr.w, top: dr.y, width: left + src.w * k - dr.x - dr.w, height: dr.h }} />
            <div className="absolute border-2 border-white/90 shadow-[0_0_0_1px_rgb(0_0_0/0.4)]" style={{ left: dr.x, top: dr.y, width: dr.w, height: dr.h, cursor: "move" }} onPointerDown={(e) => startDrag("move", e)}>
              <span className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/35" />
              <span className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/35" />
              <span className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/35" />
              <span className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/35" />
              {[...corners, ...edges].map((h) => (
                <span key={h} role="presentation" onPointerDown={(e) => startDrag(h, e)} className={cx("absolute -translate-x-1/2 -translate-y-1/2 rounded-[4px] border border-black/40 bg-white shadow-md", h.length === 2 ? "size-3.5" : "h-2.5 w-5", (h === "e" || h === "w") && "!h-5 !w-2.5")} style={pos(h)} />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="cs-glass flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-x-0 border-b-0 px-3 py-2.5">
        <div className="flex max-w-full gap-1 overflow-x-auto" role="radiogroup" aria-label="Crop shape">
          {ASPECTS.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={aspectId === a.id} onClick={() => pickAspect(a.id)} className={cx("cs-btn !h-8 !px-2.5 !text-[12px]", aspectId === a.id && "!border-cs-text/50 !bg-white/15")}>
              {a.label}
            </button>
          ))}
        </div>
        <span className="cs-num font-mono text-[12px] text-cs-muted">
          {Math.round(rect.w)} × {Math.round(rect.h)} px
        </span>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onClear} disabled={busy} title="Go back to the whole picture">
            {initial ? "Remove crop" : "Reset"}
          </Button>
          <Button onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onApply(rect)} disabled={busy || full} busy={busy}>
            Apply crop
          </Button>
        </div>
      </div>
    </div>
  );
}
