"use client";

import { useState } from "react";
import { BRAND_PALETTE } from "@/lib/brand";
import { FIT_MODES, RATIOS, computeFrame, type FitMode, type FrameOptions, type RatioId } from "@/lib/svg/frame";
import { Section, Segmented, Slider, Swatch, Toggle, cx } from "./ui";
import { IconCheckerboard, IconFrame } from "./icons";

const BACKDROPS = ["#FFFFFF", "#F5F1E8", "#17191E", "#D9B978", "#7896D4", "#E78B83"];

export function FramePanel({
  frame,
  onFrame,
  art,
  guides,
  onGuides,
}: {
  frame: FrameOptions;
  onFrame: (patch: Partial<FrameOptions>) => void;
  art: { w: number; h: number };
  guides: boolean;
  onGuides: (v: boolean) => void;
}) {
  const g = computeFrame(art.w, art.h, frame);
  const [custom, setCustom] = useState(frame.background ?? "#D9B978");
  const choices = Array.from(new Set([...BACKDROPS, ...BRAND_PALETTE.map((c) => c.hex.toUpperCase())])).slice(0, 10);

  return (
    <div className="flex flex-col">
      <Section title="Canvas size" icon={<IconFrame />} summary={`${g.W} × ${g.H} px`} defaultOpen>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Aspect ratio">
          {RATIOS.map((r) => {
            const active = frame.ratio === r.id;
            const [w, h] = r.size ?? [art.w, art.h];
            const aspect = w / h;
            return (
              <button key={r.id} type="button" role="radio" aria-checked={active} title={r.hint} onClick={() => onFrame({ ratio: r.id as RatioId })} className="cs-card flex flex-col items-center gap-1.5 !px-1 !pb-2 !pt-2.5">
                <span className="flex h-8 items-center">
                  <span
                    className={cx("block rounded-[3px] border-[1.5px] transition-colors", active ? "border-cs-text bg-ink/[0.08]" : "border-cs-muted", !r.size && "border-dashed")}
                    style={{ width: aspect >= 1 ? 30 : 30 * aspect, height: aspect >= 1 ? 30 / aspect : 30 }}
                  />
                </span>
                <span className={cx("text-[11.5px] font-semibold", active ? "text-cs-text" : "text-cs-muted")}>{r.label}</span>
              </button>
            );
          })}
        </div>
        <p className="-mt-2 text-[12px] text-cs-muted">{RATIOS.find((r) => r.id === frame.ratio)?.hint}</p>

        <div>
          <Segmented<FitMode> label="Fit" value={frame.fit} onChange={(fit) => onFrame({ fit })} options={FIT_MODES.map((f) => ({ id: f.id, label: f.label, title: f.hint }))} />
          <p className="mt-1.5 text-[12px] text-cs-muted">{FIT_MODES.find((f) => f.id === frame.fit)?.hint}</p>
        </div>
        <Slider label="Margin" hint="Space kept around the picture. Use it as a safe margin for printing." value={frame.padding} min={0} max={30} defaultValue={0} disabled={frame.fit === "crop"} format={(v) => `${v}%`} onChange={(padding) => onFrame({ padding })} />
      </Section>

      <Section title="Backdrop" icon={<IconCheckerboard />} summary={frame.background ?? "transparent"} defaultOpen>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="Transparent backdrop"
            aria-pressed={frame.background === null}
            title="Transparent"
            onClick={() => onFrame({ background: null })}
            className={cx("cs-checker-light size-7 rounded-lg ring-1 ring-ink/15 transition-transform hover:scale-110", frame.background === null && "ring-2 ring-cs-text ring-offset-2 ring-offset-cs-surface")}
            style={{ ["--t" as string]: "10px" } as React.CSSProperties}
          />
          {choices.map((c) => (
            <Swatch key={c} color={c} size={28} active={frame.background?.toUpperCase() === c} onClick={() => onFrame({ background: c })} />
          ))}
          <label className="relative flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-cs-line-strong px-2 text-[11.5px] font-semibold text-cs-muted transition-colors hover:text-cs-text">
            <span className="size-3.5 rounded-full ring-1 ring-ink/20" style={{ background: custom }} />
            Custom
            <input
              type="color"
              className="sr-only"
              value={custom}
              onChange={(e) => {
                setCustom(e.target.value.toUpperCase());
                onFrame({ background: e.target.value.toUpperCase() });
              }}
            />
          </label>
        </div>
        <p className="text-[12px] leading-snug text-cs-muted">
          A transparent backdrop stays transparent in SVG, PNG and PDF. JPEG has no transparency, so it uses the colour chosen here (white when there is none).
        </p>
      </Section>

      <Section title="Guides" summary={guides ? "safe margin" : "off"}>
        <Toggle label="Safe-margin guide" hint="Preview only — never exported." checked={guides} onChange={onGuides} note="A dashed line 5% in from every edge. Keep important details inside it so nothing is lost when printing or trimming." />
      </Section>
    </div>
  );
}
