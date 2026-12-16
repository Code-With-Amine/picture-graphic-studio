"use client";

import { useRef, useState } from "react";
import { cx } from "@/components/ui/controls";

export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/avif"];
export const MAX_BYTES = 20 * 1024 * 1024;

export function validateFile(file: File): string | null {
  if (!file.type.startsWith("image/")) return "That isn't an image file.";
  if (!ACCEPTED_TYPES.includes(file.type))
    return `${file.type.replace("image/", "").toUpperCase()} isn't supported yet — use PNG, JPEG, WebP, GIF, BMP or AVIF.`;
  if (file.size > MAX_BYTES) return "That file is over 20 MB. Try a smaller export.";
  return null;
}

export function Dropzone({ onFile, error }: { onFile: (f: File) => void; error?: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div className="flex h-full w-full items-center justify-center p-6">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) onFile(f);
        }}
        className={cx(
          "group relative flex w-full max-w-xl flex-col items-center rounded-2xl border border-dashed px-8 py-14 text-center transition-all",
          "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-iris-500",
          over ? "border-iris-400 bg-iris-500/10" : "border-ink-600 bg-ink-850/60 hover:border-ink-600 hover:bg-ink-850",
        )}
      >
        <PixelToVectorIcon />
        <p className="mt-6 text-lg font-semibold tracking-tight text-fog-100">Drop a rough image here</p>
        <p className="mt-1.5 text-sm text-fog-500">
          or <span className="text-iris-400 underline-offset-4 group-hover:underline">browse files</span> · paste with
          <kbd className="mx-1 rounded border border-ink-600 bg-ink-800 px-1.5 py-0.5 font-mono text-[11px] text-fog-300">
            ⌘/Ctrl V
          </kbd>
        </p>
        <p className="mt-5 font-mono text-[11px] uppercase tracking-wider text-fog-500">
          PNG · JPEG · WebP · GIF · BMP · AVIF — up to 20 MB
        </p>
        <p className="mt-4 text-xs text-fog-500">Everything runs in your browser. Nothing is uploaded.</p>
        {error && (
          <p role="alert" className="mt-5 rounded-md bg-coral-500/10 px-3 py-2 text-[13px] text-coral-500">
            {error}
          </p>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function PixelToVectorIcon() {
  return (
    <svg width="112" height="56" viewBox="0 0 112 56" aria-hidden className="opacity-90">
      {/* pixel blob */}
      {[
        [8, 20], [16, 12], [24, 12], [16, 20], [24, 20], [32, 20], [8, 28], [16, 28], [24, 28], [32, 28], [16, 36], [24, 36],
      ].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="8" height="8" fill={i % 3 === 0 ? "#6845f0" : "#7c5cff"} />
      ))}
      <path d="M48 28h14m-4-4 4 4-4 4" stroke="#868599" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {/* smooth vector */}
      <path d="M74 30c0-10 8-18 16-18s14 6 14 15-7 17-15 17-15-5-15-14Z" fill="#7c5cff" />
      <circle cx="74" cy="30" r="2.4" fill="#eeedf5" />
      <circle cx="90" cy="12" r="2.4" fill="#eeedf5" />
      <circle cx="104" cy="27" r="2.4" fill="#eeedf5" />
      <circle cx="89" cy="44" r="2.4" fill="#eeedf5" />
    </svg>
  );
}
