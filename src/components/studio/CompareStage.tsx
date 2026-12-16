"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FrameGeometry, FrameOptions } from "@/lib/svg/frame";
import { cx } from "@/components/ui/controls";

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * Before/after comparison. Both layers share the exact same frame geometry,
 * so the original lines up pixel-perfectly with the traced graphic.
 */
export function CompareStage({
  originalUrl,
  svgUrl,
  geometry,
  artSize,
  frame,
  pixelatedBefore,
  dimmed,
}: {
  originalUrl: string;
  svgUrl: string | null;
  geometry: FrameGeometry | null;
  artSize: { w: number; h: number } | null;
  frame: FrameOptions;
  pixelatedBefore: boolean;
  dimmed: boolean;
}) {
  const [boxRef, box] = useElementSize<HTMLDivElement>();
  const [pos, setPos] = useState(50);
  const dragging = useRef(false);
  const frameRef = useRef<HTMLDivElement>(null);

  const W = geometry?.W ?? artSize?.w ?? 1;
  const H = geometry?.H ?? artSize?.h ?? 1;
  const pad = 32;
  const k = Math.max(0, Math.min((box.width - pad * 2) / W, (box.height - pad * 2) / H));
  const dispW = Math.floor(W * k);
  const dispH = Math.floor(H * k);

  const update = useCallback((clientX: number) => {
    const r = frameRef.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  }, []);

  useEffect(() => {
    const up = () => (dragging.current = false);
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, []);

  const art =
    geometry && artSize
      ? {
          left: `${(geometry.tx / W) * 100}%`,
          top: `${(geometry.ty / H) * 100}%`,
          width: `${((artSize.w * geometry.s) / W) * 100}%`,
          height: `${((artSize.h * geometry.s) / H) * 100}%`,
        }
      : { left: 0, top: 0, width: "100%", height: "100%" };

  const bg = frame.fit === "fit-color" ? frame.background : undefined;

  return (
    <div ref={boxRef} className="relative flex h-full w-full items-center justify-center overflow-hidden">
      {dispW > 0 && (
        <div
          ref={frameRef}
          className="checker relative select-none overflow-hidden rounded-sm shadow-2xl shadow-black/60 ring-1 ring-white/5 touch-none"
          style={{ width: dispW, height: dispH, cursor: svgUrl ? "ew-resize" : "default" }}
          onPointerDown={(e) => {
            if (!svgUrl) return;
            dragging.current = true;
            (e.target as Element).setPointerCapture?.(e.pointerId);
            update(e.clientX);
          }}
          onPointerMove={(e) => dragging.current && update(e.clientX)}
        >
          {/* AFTER (full) */}
          {svgUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={svgUrl}
              alt="Picture graphic result"
              draggable={false}
              className={cx("absolute inset-0 h-full w-full transition-opacity", dimmed && "opacity-60")}
            />
          )}

          {/* BEFORE (clipped to the left of the handle) */}
          <div
            className="absolute inset-0"
            style={{
              clipPath: svgUrl ? `inset(0 ${100 - pos}% 0 0)` : undefined,
              background: bg,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={originalUrl}
              alt="Original upload"
              draggable={false}
              className="absolute max-w-none"
              style={{ ...art, imageRendering: pixelatedBefore ? "pixelated" : "auto" }}
            />
          </div>

          {svgUrl && (
            <>
              <div className="pointer-events-none absolute inset-y-0 w-px bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.6)]" style={{ left: `${pos}%` }} />
              <button
                type="button"
                role="slider"
                aria-label="Compare before and after"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(pos)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 5));
                  if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 5));
                }}
                className="absolute top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink-900 shadow-lg shadow-black/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris-400"
                style={{ left: `${pos}%` }}
              >
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
                  <path d="M6.5 5 3 9l3.5 4M11.5 5 15 9l-3.5 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <Label side="left">Before</Label>
              <Label side="right">After</Label>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Label({ side, children }: { side: "left" | "right"; children: string }) {
  return (
    <span
      className={cx(
        "pointer-events-none absolute top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white backdrop-blur",
        side === "left" ? "left-3" : "right-3",
      )}
    >
      {children}
    </span>
  );
}
