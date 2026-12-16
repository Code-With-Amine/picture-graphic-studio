"use client";

import { Field, Section, Segmented, Slider, Swatch, Toggle, cx } from "@/components/ui/controls";
import { MAX_BRAND_COLORS } from "@/lib/brand";
import type { DetailLevel, PaletteMode, TraceSettings } from "@/lib/pipeline/types";
import { FIT_MODES, RATIOS, type FitMode, type FrameOptions, type RatioId } from "@/lib/svg/frame";

export function ControlsPanel({
  settings,
  onSettings,
  frame,
  onFrame,
  resultPalette,
}: {
  settings: TraceSettings;
  onSettings: (patch: Partial<TraceSettings>) => void;
  frame: FrameOptions;
  onFrame: (patch: Partial<FrameOptions>) => void;
  resultPalette: string[];
}) {
  const brand = settings.brandPalette;

  return (
    <div className="flex flex-col">
      <Section title="Graphic">
        <Field label="Detail" hint="Higher keeps smaller shapes and finer edges.">
          <Segmented<DetailLevel>
            label="Detail"
            value={settings.detail}
            onChange={(detail) => onSettings({ detail })}
            options={[
              { id: "low", label: "Bold" },
              { id: "medium", label: "Balanced" },
              { id: "high", label: "Fine" },
            ]}
          />
        </Field>
        <Field label="Smoothness" value={settings.smoothness} hint="Rounds pixel stair-steps into clean curves.">
          <Slider label="Smoothness" value={settings.smoothness} min={0} max={100} onChange={(smoothness) => onSettings({ smoothness })} />
        </Field>
        <Toggle
          label="Clean up specks"
          hint="Removes stray pixels and compression noise."
          checked={settings.despeckle}
          onChange={(despeckle) => onSettings({ despeckle })}
        />
      </Section>

      <Section title="Color">
        <Segmented<PaletteMode>
          label="Color source"
          value={settings.paletteMode}
          onChange={(paletteMode) => onSettings({ paletteMode })}
          options={[
            { id: "auto", label: "Original colors" },
            { id: "brand", label: "Brand palette" },
          ]}
        />

        {settings.paletteMode === "auto" ? (
          <Field label="Number of colors" value={settings.colors} hint="Fewer colors = flatter, bolder graphic.">
            <Slider label="Number of colors" value={settings.colors} min={2} max={24} onChange={(colors) => onSettings({ colors })} />
          </Field>
        ) : (
          <Field label="Brand colors" hint="Every shape snaps to its nearest brand color. Click a swatch to edit.">
            <div className="flex flex-wrap items-center gap-2">
              {brand.map((hex, i) => (
                <span key={i} className="group relative">
                  <label className="block cursor-pointer" title={`Edit ${hex}`}>
                    <Swatch color={hex} size={28} />
                    <input
                      type="color"
                      value={hex}
                      className="sr-only"
                      onChange={(e) => {
                        const next = [...brand];
                        next[i] = e.target.value.toUpperCase();
                        onSettings({ brandPalette: next });
                      }}
                    />
                  </label>
                  {brand.length > 2 && (
                    <button
                      type="button"
                      aria-label={`Remove ${hex}`}
                      onClick={() => onSettings({ brandPalette: brand.filter((_, j) => j !== i) })}
                      className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center rounded-full bg-ink-600 text-[10px] leading-none text-fog-100 group-hover:flex"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
              {brand.length < MAX_BRAND_COLORS && (
                <label
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-dashed border-ink-600 text-fog-500 hover:border-fog-500 hover:text-fog-300"
                  title="Add color"
                >
                  +
                  <input
                    type="color"
                    className="sr-only"
                    defaultValue="#ffffff"
                    onChange={(e) => onSettings({ brandPalette: [...brand, e.target.value.toUpperCase()] })}
                  />
                </label>
              )}
            </div>
          </Field>
        )}

        {resultPalette.length > 0 && (
          <div>
            <p className="mb-2 text-[11.5px] text-fog-500">In this graphic</p>
            <div className="flex flex-wrap gap-1.5">
              {resultPalette.map((c) => (
                <Swatch key={c} color={c} size={18} title={c} />
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section title="Canvas">
        <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Aspect ratio">
          {RATIOS.map((r) => {
            const active = frame.ratio === r.id;
            const [w, h] = r.size ?? [1, 1];
            const aspect = w / h;
            return (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={active}
                title={r.hint}
                onClick={() => onFrame({ ratio: r.id as RatioId })}
                className={cx(
                  "flex flex-col items-center gap-1.5 rounded-lg px-1 pb-2 pt-2.5 ring-1 transition focus-visible:outline-2 focus-visible:outline-iris-500",
                  active ? "bg-iris-500/12 ring-iris-500/70" : "bg-ink-900 ring-ink-700 hover:ring-ink-600",
                )}
              >
                <span className="flex h-7 items-center">
                  {r.size ? (
                    <span
                      className={cx("block rounded-[2px] border-[1.5px]", active ? "border-iris-400" : "border-fog-500")}
                      style={{ width: aspect >= 1 ? 26 : 26 * aspect, height: aspect >= 1 ? 26 / aspect : 26 }}
                    />
                  ) : (
                    <span className={cx("block h-5 w-6 rounded-[2px] border-[1.5px] border-dashed", active ? "border-iris-400" : "border-fog-500")} />
                  )}
                </span>
                <span className={cx("text-[11px] font-medium", active ? "text-fog-100" : "text-fog-300")}>{r.label}</span>
              </button>
            );
          })}
        </div>
        <p className="-mt-2 text-[11.5px] text-fog-500">{RATIOS.find((r) => r.id === frame.ratio)?.hint}</p>

        <Segmented<FitMode>
          label="Fit"
          size="sm"
          value={frame.fit}
          onChange={(fit) => onFrame({ fit })}
          options={FIT_MODES.map((f) => ({ id: f.id, label: f.label }))}
        />

        {frame.fit !== "crop" && (
          <Field label="Padding" value={`${frame.padding}%`}>
            <Slider label="Padding" value={frame.padding} min={0} max={30} onChange={(padding) => onFrame({ padding })} />
          </Field>
        )}

        <Field label="Background color" hint="Used by “Fit · color” and to fill transparent areas in JPEG exports.">
          <div className="flex flex-wrap items-center gap-2">
            {Array.from(new Set(["#FFFFFF", ...brand])).map((c) => (
              <Swatch key={c} color={c} size={24} active={frame.background.toUpperCase() === c.toUpperCase()} onClick={() => onFrame({ background: c })} />
            ))}
            <label className="relative flex h-6 cursor-pointer items-center gap-1.5 rounded-md bg-ink-900 px-2 text-[11px] text-fog-300 ring-1 ring-ink-700 hover:ring-ink-600">
              Custom
              <input type="color" className="sr-only" value={frame.background} onChange={(e) => onFrame({ background: e.target.value.toUpperCase() })} />
            </label>
          </div>
        </Field>
      </Section>
    </div>
  );
}
