"use client";

import { useState, type ReactNode } from "react";

/**
 * Before / after: the rough original on the left of the handle, the vector rebuild on the right.
 * A real range input does the work, so it is keyboard- and screen-reader-operable.
 */
export function CompareSlider({ before, after, label = "Compare the original picture with the vector version" }: { before: ReactNode; after: ReactNode; label?: string }) {
  const [pos, setPos] = useState(52);
  return (
    <div className="relative aspect-square select-none overflow-hidden rounded-2xl bg-paper-deep ring-1 ring-ink/10">
      <div className="absolute inset-0">{after}</div>
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        {before}
      </div>
      <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-ink/75 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-paper backdrop-blur-sm">
        Original
      </span>
      <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-paper-white/85 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-ink backdrop-blur-sm">
        Vector
      </span>
      {/* Handle */}
      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${pos}%` }} aria-hidden="true">
        <div className="absolute inset-y-0 -left-px w-0.5 bg-paper-white shadow-[0_0_0_1px_rgb(23_25_30/0.12)]" />
        <div className="absolute left-0 top-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-paper-white text-ink shadow-lift ring-1 ring-ink/10">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 6-6 6 6 6M15 6l6 6-6 6" />
          </svg>
        </div>
      </div>
      <input
        type="range"
        min={4}
        max={96}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label={label}
        aria-valuetext={`${pos}% original`}
        className="absolute inset-0 size-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
