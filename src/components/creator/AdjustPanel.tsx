"use client";

import type { ReactNode } from "react";
import { BRAND_PALETTE, MAX_BRAND_COLORS } from "@/lib/brand";
import { PRESETS, PRESET_ORDER } from "@/lib/vector/presets";
import type { Analysis, ColorMode, DetailLevel, EngineId, PresetId, VectorSettings } from "@/lib/vector/types";
import { IconBroom, IconCheckerboard, IconCpu, IconCurve, IconLayers, IconPalette, IconPlus, IconReset, IconSpark } from "./icons";
import { Button, Callout, FieldGroup, Section, Segmented, Slider, Swatch, Toggle, cx } from "./ui";

const GLYPH: Record<PresetId, ReactNode> = {
  logo: (
    <>
      <circle cx="9" cy="12" r="5" />
      <path d="M15 8h5v8h-5z" />
    </>
  ),
  flat: (
    <>
      <path d="M3 18 9 7l6 11z" />
      <circle cx="18" cy="8" r="3" />
    </>
  ),
  sticker: <path d="M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.3 7.2 18l.9-5.4L4.2 8.7l5.4-.8z" />,
  icon: (
    <>
      <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4z" />
      <circle cx="16.5" cy="16.5" r="3.5" />
    </>
  ),
  sketch: <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14 7l3 3" />,
  detailed: <path d="m12 3 9 5-9 5-9-5 9-5ZM3 12.5l9 5 9-5M3 16.5l9 5 9-5" />,
  photo: (
    <>
      <path d="M3 5h18v14H3z" />
      <path d="m3 16 5-5 4 4 3-3 6 6" />
      <circle cx="16" cy="9" r="1.3" />
    </>
  ),
};

const DETAIL_LABEL: Record<DetailLevel, string> = { low: "Fast", medium: "Balanced", high: "Fine" };

export interface AdjustProps {
  settings: VectorSettings;
  /** The user's preset choice; null = Auto. */
  presetId: PresetId | null;
  suggested: PresetId | null;
  analysis: Analysis | null;
  /** Controls differ from the preset. */
  modified: boolean;
  resultPalette: string[];
  workingSize: { w: number; h: number } | null;
  warnings: string[];
  onPreset: (id: PresetId | null) => void;
  onChange: (patch: Partial<VectorSettings>) => void;
  onReset: () => void;
}

export function AdjustPanel({ settings: s, presetId, suggested, analysis, modified, resultPalette, workingSize, warnings, onPreset, onChange, onReset }: AdjustProps) {
  const effective: PresetId = presetId ?? suggested ?? "flat";
  const base = PRESETS[effective].settings;
  const classic = s.engine === "classic";

  return (
    <div className="flex flex-col">
      {/* ---- What it is + how to treat it ---- */}
      <div className="space-y-3 border-b border-cs-line px-4 pb-4 pt-4">
        {analysis && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-cs-muted">Detected</span>
            {chips(analysis).map((c) => (
              <span key={c} className="rounded-full border border-cs-line bg-ink/[0.035] px-2.5 py-0.5 text-[11.5px] font-medium text-cs-text">
                {c}
              </span>
            ))}
          </div>
        )}

        <div role="radiogroup" aria-label="Artwork type" className="space-y-2">
          <button
            type="button"
            role="radio"
            aria-checked={presetId === null}
            onClick={() => onPreset(null)}
            className="cs-card flex w-full items-center gap-3"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl text-[#14161a]" style={{ background: "var(--cs-iris)" }}>
              <IconSpark size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-[13.5px] font-bold">Auto</span>
              <span className="block truncate text-[11.5px] text-cs-muted">{suggested ? `Using “${PRESETS[suggested].label}” for this picture` : "Chooses settings from your picture"}</span>
            </span>
          </button>

          <div className="grid grid-cols-4 gap-1.5">
            {PRESET_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={presetId === id}
                title={PRESETS[id].blurb}
                onClick={() => onPreset(id)}
                className="cs-card flex flex-col items-center gap-1 !px-1 !py-2.5 text-center"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={cx(presetId === id || (presetId === null && suggested === id) ? "text-cs-text" : "text-cs-muted")} aria-hidden="true">
                  {GLYPH[id]}
                </svg>
                <span className="text-[11px] font-semibold leading-tight">{shortLabel(id)}</span>
                {presetId === null && suggested === id && <span className="-mt-0.5 text-[9.5px] font-bold uppercase tracking-wider text-cs-gold">auto</span>}
              </button>
            ))}
          </div>
        </div>

        <p className="text-[12px] leading-snug text-cs-muted">
          <span className="font-semibold text-cs-text">{PRESETS[effective].label}.</span> {PRESETS[effective].blurb}
          {modified && (
            <>
              {" "}
              <button type="button" onClick={onReset} className="inline-flex items-center gap-1 font-semibold text-cs-sky underline-offset-2 hover:underline">
                <IconReset size={11} /> Reset to preset
              </button>
            </>
          )}
        </p>

        {warnings.map((w) => (
          <Callout key={w} tone="warn">
            {w}
          </Callout>
        ))}
      </div>

      {/* ---- Colour ---- */}
      <Section title="Colour" icon={<IconPalette />} summary={s.colorMode === "custom" ? `${s.customPalette.length} custom` : s.colorMode === "original" ? `original · ≤${s.maxColors}` : `auto · ≤${s.maxColors}`} defaultOpen>
        <FieldGroup label="Palette" hint="Auto finds a small, clean set of colours. Original keeps every distinct colour it can. Custom snaps everything to the colours you choose.">
          <Segmented<ColorMode>
            label="Colour mode"
            value={s.colorMode}
            onChange={(colorMode) => {
              const customPalette = colorMode === "custom" && s.customPalette.length < 2 ? BRAND_PALETTE.map((c) => c.hex) : s.customPalette;
              onChange({ colorMode, customPalette });
            }}
            options={[
              { id: "auto", label: "Auto" },
              { id: "original", label: "Original", title: classic ? "Not used by the Classic engine" : undefined },
              { id: "custom", label: "Custom" },
            ]}
          />
        </FieldGroup>
        {s.colorMode === "custom" ? (
          <PaletteEditor colors={s.customPalette} onChange={(customPalette) => onChange({ customPalette })} />
        ) : (
          <Slider label="Maximum colours" hint="The most colours the artwork may use. Fewer colours give a flatter, bolder graphic." value={s.maxColors} min={2} max={64} defaultValue={base.maxColors} onChange={(maxColors) => onChange({ maxColors })} />
        )}
        <Slider label="Colour reduction" hint="Higher merges similar shades into one for a cleaner, flatter look. Lower keeps subtle differences." value={s.colorReduction} defaultValue={base.colorReduction} disabled={classic || s.colorMode === "custom"} onChange={(colorReduction) => onChange({ colorReduction })} />

        {resultPalette.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-semibold text-cs-muted">In this graphic · {resultPalette.length}</span>
              <button
                type="button"
                onClick={() => onChange({ colorMode: "custom", customPalette: resultPalette.slice(0, MAX_BRAND_COLORS) })}
                className="-my-1.5 py-1.5 text-[11.5px] font-semibold text-cs-sky underline-offset-2 hover:underline"
                title="Edit these colours yourself"
              >
                Edit as custom palette
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {resultPalette.map((c) => (
                <Swatch key={c} color={c} size={20} title={c} />
              ))}
            </div>
          </div>
        )}
      </Section>

      {/* ---- Detail ---- */}
      <Section title="Detail" icon={<IconLayers />} summary={`${DETAIL_LABEL[s.detail]} · ${s.fineDetail}`}>
        <FieldGroup label="Detail level" hint="How finely the picture is analysed. Fine finds the smallest features but takes longer; Fast is best for bold, simple artwork.">
          <Segmented<DetailLevel>
            label="Detail level"
            value={s.detail}
            onChange={(detail) => onChange({ detail })}
            options={(Object.keys(DETAIL_LABEL) as DetailLevel[]).map((id) => ({ id, label: DETAIL_LABEL[id] }))}
          />
          {workingSize && <p className="mt-1.5 text-[11.5px] text-cs-muted cs-num">Analysed at {workingSize.w} × {workingSize.h} px</p>}
        </FieldGroup>
        <Slider label="Fine-detail protection" hint="Keeps thin lines and small high-contrast marks from being cleaned away." value={s.fineDetail} defaultValue={base.fineDetail} disabled={classic} onChange={(fineDetail) => onChange({ fineDetail })} />
        <Slider label="Small-region removal" hint="Merges regions smaller than this into their neighbours. Higher gives simpler artwork with fewer tiny shapes." value={s.minRegion} defaultValue={base.minRegion} disabled={classic} onChange={(minRegion) => onChange({ minRegion })} />
      </Section>

      {/* ---- Geometry ---- */}
      <Section title="Geometry" icon={<IconCurve />} summary={`smooth ${s.smoothness} · corners ${s.corners}`}>
        <Slider label="Curve smoothness" hint="Rounds pixel stair-steps into flowing curves." value={s.smoothness} defaultValue={base.smoothness} onChange={(smoothness) => onChange({ smoothness })} />
        <Slider label="Corner preservation" hint="Higher keeps more corners crisp; lower rounds them off." value={s.corners} defaultValue={base.corners} disabled={classic} onChange={(corners) => onChange({ corners })} />
        <Slider label="Path simplification" hint="Fewer anchor points and a looser fit: smaller files that are easier to edit." value={s.simplify} defaultValue={base.simplify} disabled={classic} onChange={(simplify) => onChange({ simplify })} />
        <Toggle label="Shape recognition" hint="Turns straight runs into lines and round parts into true circles and arcs instead of generic curves." checked={s.shapeFitting} disabled={classic} onChange={(shapeFitting) => onChange({ shapeFitting })} />
      </Section>

      {/* ---- Clean-up ---- */}
      <Section title="Clean-up" icon={<IconBroom />} summary={`noise ${s.denoise} · specks ${s.speckles}`}>
        <Slider label="Noise reduction" hint="Edge-preserving smoothing before colours are found. Helps with grainy or JPEG-damaged pictures." value={s.denoise} defaultValue={base.denoise} onChange={(denoise) => onChange({ denoise })} />
        <Slider label="Speckle removal" hint="Deletes isolated stray dots and flecks." value={s.speckles} defaultValue={base.speckles} onChange={(speckles) => onChange({ speckles })} />
        <Slider label="Gap filling" hint="Hides hairline seams between neighbouring shapes by adding a thin layer underneath. 0 turns it off." value={s.gapFilling} defaultValue={base.gapFilling} disabled={classic} onChange={(gapFilling) => onChange({ gapFilling })} />
        <Toggle label="Even out lighting" hint="Corrects uneven brightness from scans and photos of paper before colours are found." checked={s.evenLighting} disabled={classic} onChange={(evenLighting) => onChange({ evenLighting })} />
      </Section>

      {/* ---- Transparency ---- */}
      <Section title="Transparency" icon={<IconCheckerboard />} summary={s.removeBackground ? "background removed" : s.transparency ? "kept" : "flattened"}>
        <Toggle
          label="Keep transparency"
          hint="Transparent areas of the picture stay transparent. Off flattens the picture onto white first."
          checked={s.transparency}
          disabled={classic}
          note={analysis && analysis.transparentFraction > 0.01 ? `${Math.round(analysis.transparentFraction * 100)}% of this picture is transparent.` : undefined}
          onChange={(transparency) => onChange({ transparency })}
        />
        <Toggle
          label="Remove background"
          hint="Makes the plain background around the artwork transparent. Works when the picture has one uniform background colour touching its edges."
          checked={s.removeBackground}
          disabled={classic}
          onChange={(removeBackground) => onChange({ removeBackground })}
        />
      </Section>

      {/* ---- Engine ---- */}
      <Section title="Engine" icon={<IconCpu />} summary={classic ? "Classic" : "Studio"}>
        <FieldGroup label="Vector engine" hint="Studio is the full pipeline. Classic is the original tracer: fewer controls, but a useful second opinion on difficult pictures.">
          <Segmented<EngineId>
            label="Vector engine"
            value={s.engine}
            onChange={(engine) => onChange({ engine })}
            options={[
              { id: "studio", label: "Studio" },
              { id: "classic", label: "Classic" },
            ]}
          />
        </FieldGroup>
        <Callout tone="info">
          {classic ? "Classic uses colours, detail, smoothness and the clean-up sliders. The other controls are switched off." : "Studio finds shared boundaries once, so neighbouring shapes fit together without gaps or overlaps."}
        </Callout>
      </Section>
    </div>
  );
}

function chips(a: Analysis): string[] {
  const out = [a.kind];
  if (a.dominantColors > 0) out.push(`${a.dominantColors >= 64 ? "64+" : a.dominantColors} colours`);
  if (a.transparentFraction > 0.01) out.push("Transparent areas");
  if (a.blockSize > 1) out.push(`Pixelated ×${a.blockSize}`);
  else if (a.noise > 4) out.push("Noisy");
  return out;
}

function shortLabel(id: PresetId): string {
  return { logo: "Logo", flat: "Flat", sticker: "Sticker", icon: "Icon", sketch: "Sketch", detailed: "Detailed", photo: "Photo" }[id];
}

const NEXT_COLOURS = ["#D9B978", "#7896D4", "#E78B83", "#F5F1E8", "#17191E", "#7FD8E8", "#A58AE8", "#7FD1A8"];

function PaletteEditor({ colors, onChange }: { colors: string[]; onChange: (c: string[]) => void }) {
  const next = () => NEXT_COLOURS.find((c) => !colors.some((x) => x.toUpperCase() === c)) ?? "#808080";
  return (
    <FieldGroup label="Your colours" hint="Every shape snaps to its nearest colour in this list. Click a swatch to change it.">
      <div className="flex flex-wrap items-center gap-2">
        {colors.map((hex, i) => (
          <span key={`${i}-${hex}`} className="group relative">
            <label className="block cursor-pointer" title={`Change ${hex}`}>
              <Swatch color={hex} size={28} />
              <input
                type="color"
                value={hex}
                className="sr-only"
                aria-label={`Colour ${i + 1}: ${hex}`}
                onChange={(e) => onChange(colors.map((c, j) => (j === i ? e.target.value.toUpperCase() : c)))}
              />
            </label>
            {colors.length > 2 && (
              <button
                type="button"
                aria-label={`Remove ${hex}`}
                onClick={() => onChange(colors.filter((_, j) => j !== i))}
                className="absolute -right-1.5 -top-1.5 hidden size-4 items-center justify-center rounded-full bg-cs-raised text-[10px] leading-none ring-1 ring-cs-line-strong group-focus-within:flex group-hover:flex"
              >
                ×
              </button>
            )}
          </span>
        ))}
        {colors.length < MAX_BRAND_COLORS && (
          <button
            type="button"
            aria-label="Add a colour"
            title="Add a colour, then click it to change it"
            onClick={() => onChange([...colors, next()])}
            className="flex size-7 items-center justify-center rounded-lg border border-dashed border-cs-line-strong text-cs-muted transition-colors hover:border-cs-text hover:text-cs-text"
          >
            <IconPlus size={14} />
          </button>
        )}
      </div>
      <div className="mt-3">
        <Button variant="ghost" className="!h-7 !px-2 text-[11.5px]" onClick={() => onChange(BRAND_PALETTE.map((c) => c.hex))}>
          Use the StreamSphere palette
        </Button>
      </div>
    </FieldGroup>
  );
}
