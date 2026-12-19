"use client";

import { useId, useMemo, useRef, useState } from "react";
import { FORMAT_META, downloadBlob, exportGraphic, rasterProblem, type ExportFormat } from "@/lib/export/exporters";
import { validateExport, type Validation } from "@/lib/export/validate";
import { fromMm, formatBytes, formatNumber, safeName, toMm, type Unit } from "@/lib/creator/format";
import type { FrameOptions } from "@/lib/svg/frame";
import { IconBag, IconCheck, IconCopy, IconDownload, IconWarn } from "./icons";
import { Button, Callout, FieldGroup, Segmented, Slider, cx } from "./ui";

export interface ExportState {
  format: ExportFormat;
  /** screen = pixels (or the canvas size for vector files) · print = a real-world size */
  sizeMode: "screen" | "print";
  pixelWidth: number;
  printWidth: number;
  unit: Exclude<Unit, "px">;
  dpi: number;
  quality: number;
  /** "" = automatic */
  name: string;
}

/** pixelWidth 0 = "twice the canvas" until the user chooses a width. */
export const DEFAULT_EXPORT: ExportState = { format: "svg", sizeMode: "screen", pixelWidth: 0, printWidth: 30, unit: "cm", dpi: 300, quality: 92, name: "" };

const RASTER: ExportFormat[] = ["png", "jpeg"];

export interface Output {
  pixelWidth: number;
  pixelHeight: number;
  physical?: { widthMm: number; heightMm: number };
  dpi?: number;
  problem: string | null;
}

/** Works out the final pixel size, print size and resolution from the panel's choices. */
export function resolveOutput(st: ExportState, W: number, H: number): Output {
  const raster = RASTER.includes(st.format);
  if (st.sizeMode === "print") {
    const widthMm = toMm(Math.max(1, st.printWidth), st.unit);
    const heightMm = (widthMm * H) / W;
    const pixelWidth = Math.max(1, Math.round((widthMm / 25.4) * st.dpi));
    const pixelHeight = Math.max(1, Math.round((pixelWidth * H) / W));
    return { pixelWidth, pixelHeight, physical: { widthMm, heightMm }, dpi: st.dpi, problem: raster ? rasterProblem(pixelWidth, pixelHeight) : null };
  }
  const pixelWidth = Math.max(16, Math.round(st.pixelWidth > 0 ? st.pixelWidth : W * 2));
  const pixelHeight = Math.max(1, Math.round((pixelWidth * H) / W));
  return { pixelWidth, pixelHeight, problem: raster ? rasterProblem(pixelWidth, pixelHeight) : null };
}

export function ExportPanel({
  svg,
  vectorUrl,
  W,
  H,
  baseName,
  frame,
  state,
  onState,
  busyEngine,
  onOrder,
  onEditBackdrop,
}: {
  svg: string | null;
  vectorUrl: string | null;
  W: number;
  H: number;
  baseName: string;
  frame: FrameOptions;
  state: ExportState;
  onState: (patch: Partial<ExportState>) => void;
  /** The engine is still producing a result. */
  busyEngine: boolean;
  onOrder: () => void;
  onEditBackdrop: () => void;
}) {
  const nameId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<{ file: string; size: number; validation: Validation } | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const raster = RASTER.includes(state.format);
  const meta = FORMAT_META[state.format];
  const out = useMemo(() => resolveOutput(state, W, H), [state, W, H]);
  const svgBytes = useMemo(() => (svg ? new Blob([svg]).size : 0), [svg]);
  const autoName = `${safeName(baseName)}-vector${raster ? `-${out.pixelWidth}px` : ""}`;
  const fileBase = state.name.trim() ? safeName(state.name, autoName) : autoName;
  const filename = `${fileBase}.${meta.ext}`;
  const ready = !!svg && !busyEngine && !out.problem;

  async function run() {
    if (!svg) return;
    setBusy(true);
    setError(null);
    setReport(null);
    try {
      const blob = await exportGraphic(svg, W, H, {
        format: state.format,
        scale: 1,
        pixelWidth: raster ? out.pixelWidth : undefined,
        quality: state.quality / 100,
        jpegBackground: frame.background ?? "#FFFFFF",
        dpi: raster ? out.dpi : undefined,
        physical: out.physical,
        title: baseName,
      });
      const validation = await validateExport(blob, {
        format: state.format,
        width: raster ? out.pixelWidth : W,
        height: raster ? out.pixelHeight : H,
        dpi: raster ? out.dpi : undefined,
        transparent: state.format === "png" || state.format === "svg" ? frame.background === null : undefined,
        physical: state.format === "svg" || state.format === "pdf" ? out.physical : undefined,
      });
      downloadBlob(blob, filename);
      setReport({ file: filename, size: blob.size, validation });
      requestAnimationFrame(() => reportRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The export failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copySvg() {
    if (!svg) return;
    try {
      await navigator.clipboard.writeText(svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Your browser blocked copying. Download the SVG instead.");
    }
  }

  return (
    <div className="space-y-5 px-4 py-4">
      {/* ---- Format ---- */}
      <div role="radiogroup" aria-label="Export format" className="grid grid-cols-2 gap-2">
        {(Object.keys(FORMAT_META) as ExportFormat[]).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={state.format === f} onClick={() => onState({ format: f })} className="cs-card">
            <span className="flex items-baseline justify-between">
              <span className="font-display text-[15px] font-extrabold tracking-tight">{FORMAT_META[f].label}</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-cs-muted">{f === "svg" || f === "pdf" ? "vector" : "raster"}</span>
            </span>
            <span className="mt-0.5 block text-[11.5px] leading-snug text-cs-muted">{FORMAT_META[f].blurb.split(" · ")[1]}</span>
          </button>
        ))}
      </div>
      <p className="-mt-2 text-[12px] leading-snug text-cs-muted">{meta.detail}</p>

      {/* ---- Size ---- */}
      <FieldGroup label="Size" hint="Vector files scale to any size. Pick the size you need now; raster files are made at exactly this size.">
        <Segmented<ExportState["sizeMode"]>
          label="Size mode"
          value={state.sizeMode}
          onChange={(sizeMode) => onState({ sizeMode })}
          options={[
            { id: "screen", label: raster ? "Pixels" : "Screen" },
            { id: "print", label: "Print size" },
          ]}
        />
        {state.sizeMode === "screen" ? (
          raster ? (
            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((k) => (
                  <button key={k} type="button" aria-pressed={out.pixelWidth === W * k} onClick={() => onState({ pixelWidth: W * k })} className={cx("cs-btn !h-8 !px-0", out.pixelWidth === W * k && "!border-cs-text/60 !bg-cs-raised")}>
                    {k}×
                  </button>
                ))}
              </div>
              <NumberField label="Width" suffix="px" value={out.pixelWidth} min={16} max={16384} onChange={(pixelWidth) => onState({ pixelWidth })} />
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-cs-muted">
              Canvas {W} × {H} units. {state.format === "pdf" ? "The PDF page is the same shape and scales to any print size." : "Scales to any size without losing sharpness."}
            </p>
          )
        ) : (
          <div className="mt-3 space-y-2.5">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <NumberField label="Width" value={state.printWidth} min={1} max={500} step={0.5} onChange={(printWidth) => onState({ printWidth })} />
              </div>
              <div className="w-[7.2rem]">
                <Segmented<Exclude<Unit, "px">>
                  label="Unit"
                  value={state.unit}
                  onChange={(unit) => onState({ unit, printWidth: +fromMm(toMm(state.printWidth, state.unit), unit).toFixed(2) })}
                  options={[
                    { id: "cm", label: "cm" },
                    { id: "mm", label: "mm" },
                    { id: "in", label: "in" },
                  ]}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { l: "10 cm", mm: 100 },
                { l: "A4", mm: 210 },
                { l: "A3", mm: 297 },
                { l: "30 cm", mm: 300 },
                { l: "40 cm", mm: 400 },
              ].map((p) => (
                <button key={p.l} type="button" onClick={() => onState({ printWidth: +fromMm(p.mm, state.unit).toFixed(2) })} className="cs-btn !h-7 !rounded-full !px-2.5 !text-[11.5px]" title={`${p.mm / 10} cm wide`}>
                  {p.l}
                </button>
              ))}
            </div>
            {raster && (
              <div>
                <span className="mb-1.5 block text-[12px] font-semibold text-cs-muted">Resolution</span>
                <Segmented<string> label="Resolution" value={String(state.dpi)} onChange={(v) => onState({ dpi: Number(v) })} options={[150, 300, 600].map((d) => ({ id: String(d), label: `${d} dpi` }))} />
              </div>
            )}
          </div>
        )}
        <p className="cs-num mt-2.5 text-[12px] text-cs-muted">
          {raster ? (
            <>
              <span className="font-semibold text-cs-text">
                {formatNumber(out.pixelWidth)} × {formatNumber(out.pixelHeight)} px
              </span>
              {out.physical && (
                <>
                  {" "}
                  · {fromMm(out.physical.widthMm, state.unit).toFixed(1)} × {fromMm(out.physical.heightMm, state.unit).toFixed(1)} {state.unit} @ {state.dpi} dpi
                </>
              )}
            </>
          ) : out.physical ? (
            <span className="font-semibold text-cs-text">
              {fromMm(out.physical.widthMm, state.unit).toFixed(1)} × {fromMm(out.physical.heightMm, state.unit).toFixed(1)} {state.unit}
            </span>
          ) : null}
        </p>
        {out.problem && <Callout tone="error">{out.problem}</Callout>}
        {state.sizeMode === "print" && (
          <p className="mt-2 text-[11.5px] leading-snug text-cs-faint">Files are RGB, with no bleed, crop marks or colour profile. Check your printer&rsquo;s requirements before sending them off.</p>
        )}
      </FieldGroup>

      {state.format === "jpeg" && <Slider label="JPEG quality" value={state.quality} min={60} max={100} onChange={(quality) => onState({ quality })} hint="Higher is sharper and larger. 90 is a good balance for print." />}

      {/* ---- Backdrop note ---- */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-cs-line bg-ink/[0.025] px-3 py-2.5">
        <div className="min-w-0 text-[12px] leading-snug">
          <span className="font-semibold">Backdrop</span>
          <span className="block text-cs-muted">
            {frame.background ? `Solid ${frame.background.toUpperCase()}` : state.format === "jpeg" ? "Transparent areas become white" : "Transparent"}
          </span>
        </div>
        <button type="button" onClick={onEditBackdrop} className="text-[12px] font-semibold text-cs-sky underline-offset-2 hover:underline">
          Change
        </button>
      </div>

      {/* ---- Name ---- */}
      <div>
        <label htmlFor={nameId} className="mb-1.5 block text-[12.5px] font-semibold">
          File name
        </label>
        <div className="flex items-center gap-2">
          <input id={nameId} className="cs-input" value={state.name} placeholder={autoName} spellCheck={false} onChange={(e) => onState({ name: e.target.value })} />
          <span className="font-mono text-[12px] text-cs-muted">.{meta.ext}</span>
        </div>
      </div>

      {/* ---- Preview ---- */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-cs-muted">
          <span className="font-semibold uppercase tracking-[0.1em]">Export preview</span>
          <span className="cs-num">{state.format === "svg" ? formatBytes(svgBytes) : meta.label}</span>
        </div>
        <div className="flex items-center justify-center rounded-xl border border-cs-line bg-cs-sunken p-3">
          <div className="cs-board overflow-hidden rounded-[3px]" style={{ aspectRatio: `${W} / ${H}`, maxHeight: 190, maxWidth: "100%", height: 190, background: frame.background ?? undefined }}>
            <div className={cx("size-full", frame.background === null && "cs-checker-light")} style={frame.background === null ? ({ ["--t" as string]: "12px" } as React.CSSProperties) : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {vectorUrl ? <img src={vectorUrl} alt="How the exported file will look" className="size-full object-contain" draggable={false} /> : <div className="size-full" />}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <Callout tone="error" title="Export failed">
          {error}
        </Callout>
      )}

      {report && (
        <div ref={reportRef} className="scroll-mb-40 rounded-xl border border-cs-line bg-ink/[0.025] p-3">
          <div className="flex items-center gap-2">
            <span className={cx("flex size-5 items-center justify-center rounded-full text-white", report.validation.ok ? "bg-cs-ok" : "bg-cs-gold")}>{report.validation.ok ? <IconCheck size={13} strokeWidth={2.6} /> : <IconWarn size={12} strokeWidth={2.4} />}</span>
            <p className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{report.validation.ok ? "Saved and checked" : "Saved — please review"}</p>
            <span className="cs-num font-mono text-[11.5px] text-cs-muted">{formatBytes(report.size)}</span>
          </div>
          <ul className="mt-2 space-y-1">
            {report.validation.checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2 text-[12px] leading-snug">
                <span className={cx("mt-0.5 shrink-0", c.ok ? "text-cs-ok" : "text-cs-err")}>{c.ok ? <IconCheck size={12} strokeWidth={2.6} /> : <IconWarn size={12} />}</span>
                <span>
                  <span className={c.ok ? "text-cs-text" : "font-semibold text-cs-err"}>{c.label}</span>
                  {c.detail && <span className="text-cs-muted"> · {c.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button type="button" onClick={onOrder} disabled={!svg} className="cs-card flex w-full items-center gap-3 disabled:opacity-50">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-cs-gold/20 text-cs-gold">
          <IconBag size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[13.5px] font-bold">Print it with StreamSphere</span>
          <span className="block text-[11.5px] leading-snug text-cs-muted">Order this artwork as a poster or sticker, delivered in Morocco.</span>
        </span>
      </button>

      {/* ---- Go: stays in view however far the settings scroll ---- */}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 space-y-2 border-t border-cs-line bg-cs-surface/95 px-4 pb-4 pt-3 backdrop-blur-xl">
        <Button variant="primary" className="!h-11 w-full !text-[14px]" disabled={!ready || busy} busy={busy} onClick={run}>
          {!busy && <IconDownload size={18} />}
          {busy ? "Preparing…" : busyEngine ? "Waiting for the artwork…" : `Download ${meta.label}`}
        </Button>
        {state.format === "svg" && (
          <Button className="w-full" disabled={!svg} onClick={copySvg}>
            {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
            {copied ? "Copied" : "Copy SVG code"}
          </Button>
        )}
        <p className="cs-num truncate text-center font-mono text-[11.5px] text-cs-muted" title={filename}>
          {filename}
        </p>
      </div>
    </div>
  );
}

function NumberField({ label, value, onChange, min, max, step = 1, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; suffix?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold text-cs-muted">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className="cs-input cs-num pr-9"
          value={Number.isFinite(value) ? value : ""}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
          }}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11.5px] text-cs-muted">{suffix}</span>}
      </div>
    </div>
  );
}
