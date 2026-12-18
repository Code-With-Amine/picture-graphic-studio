"use client";

import { useState } from "react";
import { Segmented, Slider, cx } from "@/components/ui/controls";
import { FORMAT_META, downloadBlob, exportGraphic, type ExportFormat } from "@/lib/export/exporters";

export function ExportBar({
  svg,
  W,
  H,
  baseName,
  ratioLabel,
  jpegBackground,
  disabled,
}: {
  svg: string | null;
  W: number;
  H: number;
  baseName: string;
  ratioLabel: string;
  jpegBackground: string;
  disabled: boolean;
}) {
  const [format, setFormat] = useState<ExportFormat>("svg");
  const [scale, setScale] = useState(2);
  const [quality, setQuality] = useState(92);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const raster = format === "png" || format === "jpeg";
  const meta = FORMAT_META[format];
  const filename = `${baseName}-graphic-${ratioLabel}${raster ? `@${scale}x` : ""}.${meta.ext}`;

  async function onDownload() {
    if (!svg) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await exportGraphic(svg, W, H, { format, scale, quality: quality / 100, jpegBackground });
      downloadBlob(blob, filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-ink-700 bg-ink-850/95 px-4 py-3.5 backdrop-blur sm:px-5">
      <div className="flex w-full items-center gap-3 sm:w-auto">
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fog-500">Export</span>
        <div className="w-full min-w-0 sm:w-[300px]">
          <Segmented<ExportFormat>
            label="Export format"
            value={format}
            onChange={setFormat}
            options={(Object.keys(FORMAT_META) as ExportFormat[]).map((f) => ({
              id: f,
              label: FORMAT_META[f].label,
              title: FORMAT_META[f].blurb,
            }))}
          />
        </div>
      </div>

      <div className="flex min-h-9 flex-1 flex-wrap items-center gap-x-6 gap-y-2">
        {raster ? (
          <div className="flex items-center gap-2.5">
            <span className="text-[12px] text-fog-500">Size</span>
            <div className="w-[176px]">
              <Segmented<string>
                label="Export size"
                size="sm"
                value={String(scale)}
                onChange={(v) => setScale(Number(v))}
                options={["1", "2", "3", "4"].map((s) => ({ id: s, label: `${s}×` }))}
              />
            </div>
            <span className="font-mono text-[11.5px] text-fog-500">
              {Math.round(W * scale)}×{Math.round(H * scale)}
            </span>
          </div>
        ) : (
          <span className="text-[12px] text-fog-500">{meta.blurb}</span>
        )}

        {format === "jpeg" && (
          <div className="flex w-[220px] items-center gap-3">
            <span className="text-[12px] text-fog-500">Quality</span>
            <Slider label="JPEG quality" value={quality} min={60} max={100} onChange={setQuality} />
            <span className="w-8 font-mono text-[11.5px] text-fog-300">{quality}</span>
          </div>
        )}
        {format === "png" && <span className="text-[12px] text-fog-500">Transparent areas stay transparent</span>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {error && (
          <span role="alert" className="text-[12px] text-coral-500">
            {error}
          </span>
        )}
        <span className="hidden max-w-[260px] truncate font-mono text-[11.5px] text-fog-500 xl:block" title={filename}>
          {filename}
        </span>
        <button
          type="button"
          onClick={onDownload}
          disabled={disabled || !svg || busy}
          className={cx(
            "flex h-10 items-center gap-2 rounded-lg px-5 text-[13.5px] font-semibold transition",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-iris-400",
            disabled || !svg
              ? "cursor-not-allowed bg-ink-700 text-fog-500"
              : "bg-iris-500 text-white shadow-lg shadow-iris-500/25 hover:bg-iris-600",
          )}
        >
          {busy ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="M8 2v8m-3.5-3.5L8 10l3.5-3.5M3 13h10" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          Download {meta.label}
        </button>
      </div>
    </div>
  );
}
