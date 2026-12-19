"use client";

import { useRef, useState } from "react";
import { ACCEPT_ATTR } from "@/lib/creator/intake";
import { relativeTime } from "@/lib/creator/format";
import type { CreatorProject } from "@/lib/creator/projects";
import { SAMPLES, type Sample } from "@/lib/creator/samples";
import { IconCheck, IconFolder, IconShield } from "./icons";
import { Kbd, cx } from "./ui";
import { useObjectUrl } from "@/lib/creator/hooks";

/** The first thing you see: a calm place to drop a picture, a few ways to try without one, and your recent work. */
export function EmptyState({ onFile, onSample, recents, onOpen, error, busy }: { onFile: (f: File) => void; onSample: (s: Sample) => void; recents: CreatorProject[]; onOpen: (id: string) => void; error: string | null; busy: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div className="cs-scroll relative flex h-full min-h-0 flex-col items-center overflow-y-auto px-4 pb-10 pt-6 sm:px-8 sm:pt-10">
      <div className="cs-rise w-full max-w-3xl text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-cs-line bg-ink/[0.035] px-3 py-1 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-cs-muted">
          <span className="size-1.5 rounded-full" style={{ background: "var(--cs-iris)" }} />
          Creator Studio
        </p>
        <h1 className="h-display mt-4 text-[clamp(2.1rem,5vw,3.6rem)] leading-[1.04] text-balance">
          Turn any picture into{" "}
          <span className="relative inline-block whitespace-nowrap">
            clean vector art
            {/* a pearl swash under the phrase, drawn like a vector stroke */}
            <svg className="pointer-events-none absolute -bottom-2 left-0 h-3 w-full" viewBox="0 0 300 12" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="cs-swash" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0" stopColor="#7896d4" />
                  <stop offset="0.4" stopColor="#a58ae8" />
                  <stop offset="0.7" stopColor="#e78b83" />
                  <stop offset="1" stopColor="#d9b978" />
                </linearGradient>
              </defs>
              <path d="M3 8.5C70 3 160 2.5 297 6.5" fill="none" stroke="url(#cs-swash)" strokeWidth="3" strokeLinecap="round" />
            </svg>
          </span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-cs-muted text-pretty">
          Rough, pixelated or low-resolution images become crisp, editable graphics that keep the subject, the composition and the colours. Export SVG, PDF, PNG or JPEG, or print it with StreamSphere.
        </p>
      </div>

      <div
        className={cx("cs-glass cs-rise mt-8 w-full max-w-3xl rounded-[1.75rem] p-3 transition-shadow duration-300", over && "shadow-[0_0_0_2px_rgb(165_138_232/0.7),0_30px_80px_-30px_rgb(165_138_232/0.5)]")}
        style={{ animationDelay: "80ms" }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          // the studio shell also listens for drops (to replace an open picture); this one is already handled here
          e.stopPropagation();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onFile(f);
        }}
      >
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={cx("group flex w-full flex-col items-center rounded-[1.25rem] border border-dashed px-6 py-10 text-center transition-colors sm:py-14", over ? "border-cs-violet bg-cs-violet/10" : "border-cs-line-strong bg-cs-raised/60 hover:bg-cs-raised")}
        >
          <Morph />
          <span className="mt-5 font-display text-lg font-bold tracking-tight">{busy ? "Opening…" : over ? "Drop it here" : "Drop a picture here"}</span>
          <span className="mt-1 text-[13.5px] text-cs-muted">
            or <span className="font-semibold text-cs-text underline decoration-cs-line-strong underline-offset-4 group-hover:decoration-cs-text">choose a file</span> · paste with <Kbd>Ctrl</Kbd> <Kbd>V</Kbd>
          </span>
          <span className="mt-4 font-mono text-[11px] uppercase tracking-[0.14em] text-cs-faint">PNG · JPEG · WebP · GIF · BMP · AVIF</span>
        </button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT_ATTR}
          className="sr-only"
          aria-label="Choose a picture"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
        {error && (
          <p role="alert" className="mx-2 mb-1 mt-3 rounded-xl border border-cs-err/40 bg-cs-err/10 px-3.5 py-2.5 text-[13px] text-cs-text">
            {error}
          </p>
        )}
      </div>

      <div className="cs-rise mt-6 w-full max-w-3xl" style={{ animationDelay: "160ms" }}>
        <p className="mb-2.5 text-center text-[11.5px] font-semibold uppercase tracking-[0.16em] text-cs-muted">No picture handy? Try one of these</p>
        <div className="grid grid-cols-3 gap-2.5">
          {SAMPLES.map((s) => (
            <button key={s.id} type="button" disabled={busy} onClick={() => onSample(s)} className="cs-card !p-3 text-center">
              <span className="block font-display text-[13.5px] font-bold">{s.title}</span>
              <span className="mt-0.5 block text-[11.5px] text-cs-muted">{s.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {recents.length > 0 && (
        <div className="cs-rise mt-8 w-full max-w-3xl" style={{ animationDelay: "220ms" }}>
          <p className="mb-2.5 flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-cs-muted">
            <IconFolder size={14} /> Pick up where you left off
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {recents.slice(0, 4).map((p) => (
              <Recent key={p.id} p={p} onOpen={() => onOpen(p.id)} />
            ))}
          </div>
        </div>
      )}

      <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12.5px] text-cs-muted">
        <li className="flex items-center gap-1.5"><IconShield size={15} /> Runs in your browser — nothing is uploaded</li>
        <li className="flex items-center gap-1.5"><IconCheck size={15} /> Free, no account, works offline once loaded</li>
      </ul>
    </div>
  );
}

function Recent({ p, onOpen }: { p: CreatorProject; onOpen: () => void }) {
  const url = useObjectUrl(p.thumb);
  return (
    <button type="button" onClick={onOpen} className="cs-card !p-2 text-left">
      <span className="cs-checker-light block aspect-[4/3] overflow-hidden rounded-lg" style={{ ["--t" as string]: "12px" } as React.CSSProperties}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt="" className="size-full object-contain" draggable={false} />}
      </span>
      <span className="mt-2 block truncate px-1 text-[12.5px] font-semibold">{p.name}</span>
      <span className="block px-1 text-[11px] text-cs-muted">{relativeTime(p.updatedAt)}</span>
    </button>
  );
}

/** A pixel blob that dissolves into a smooth vector shape, forever. Pure CSS. */
function Morph() {
  const px = [
    [2, 3], [3, 2], [4, 2], [5, 3], [2, 4], [3, 3], [4, 3], [5, 4], [3, 4], [4, 4], [2, 5], [3, 5], [4, 5], [5, 5], [3, 6], [4, 6],
  ];
  return (
    <svg width="168" height="84" viewBox="0 0 168 84" aria-hidden="true" className="cs-float">
      <defs>
        <linearGradient id="cs-morph-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7896D4" />
          <stop offset=".5" stopColor="#A58AE8" />
          <stop offset="1" stopColor="#E78B83" />
        </linearGradient>
      </defs>
      <g className="cs-morph-a" transform="translate(6 6)">
        {px.map(([x, y], i) => (
          <rect key={i} x={x * 9} y={y * 9 - 9} width="9" height="9" fill="url(#cs-morph-g)" opacity={0.55 + (i % 4) * 0.12} />
        ))}
      </g>
      <path d="M72 42h22m-7-7 7 7-7 7" stroke="#a9a69f" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity=".8" />
      <g transform="translate(106 8)">
        <path d="M6 36C6 14 22 2 36 2s26 12 24 32S44 68 28 66 6 54 6 36Z" fill="url(#cs-morph-g)" />
        {[[6, 36], [36, 2], [60, 34], [28, 66]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3.2" fill="#f5f1e8" stroke="#15171c" strokeWidth="1.2" />
        ))}
      </g>
    </svg>
  );
}

