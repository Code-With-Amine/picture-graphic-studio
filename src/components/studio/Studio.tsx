"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BRAND_PALETTE } from "@/lib/brand";
import { DEFAULT_SETTINGS, STAGE_LABEL, type TraceSettings } from "@/lib/pipeline/types";
import { useVectorizer } from "@/lib/pipeline/useVectorizer";
import { buildFramedSvg, computeFrame, RATIOS, type FrameOptions } from "@/lib/svg/frame";
import { CompareStage } from "./CompareStage";
import { ControlsPanel } from "./ControlsPanel";
import { Dropzone, validateFile, ACCEPTED_TYPES } from "./Dropzone";
import { ExportBar } from "./ExportBar";

interface Loaded {
  file: File;
  url: string;
  w: number;
  h: number;
}

export function Studio() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<TraceSettings>({
    ...DEFAULT_SETTINGS,
    brandPalette: BRAND_PALETTE.map((c) => c.hex),
  });
  const [frame, setFrame] = useState<FrameOptions>({
    ratio: "4:5",
    fit: "crop",
    padding: 8,
    background: BRAND_PALETTE[1].hex,
  });
  const [windowDrag, setWindowDrag] = useState(false);
  const replaceInput = useRef<HTMLInputElement>(null);

  const { status, result } = useVectorizer(loaded?.file ?? null, settings);

  // ---- file intake -------------------------------------------------------
  const acceptFile = useCallback((file: File) => {
    const err = validateFile(file);
    if (err) {
      setUploadError(err);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploadError(null);
      setLoaded((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { file, url, w: img.naturalWidth, h: img.naturalHeight };
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setUploadError("This image couldn't be opened. It may be corrupted or in an unsupported format.");
    };
    img.src = url;
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
      const f = item?.getAsFile();
      if (f) acceptFile(new File([f], `pasted-${Date.now()}.${f.type.split("/")[1] || "png"}`, { type: f.type }));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [acceptFile]);

  // ---- derived graphic ---------------------------------------------------
  const artSize = result ? { w: result.width, h: result.height } : loaded ? { w: loaded.w, h: loaded.h } : null;
  const geometry = useMemo(() => (artSize ? computeFrame(artSize.w, artSize.h, frame) : null), [artSize?.w, artSize?.h, frame]); // eslint-disable-line react-hooks/exhaustive-deps

  const framedSvg = useMemo(
    () => (result && geometry ? buildFramedSvg(result.inner, geometry, frame) : null),
    [result, geometry, frame],
  );
  const svgUrl = useMemo(
    () => (framedSvg ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(framedSvg) : null),
    [framedSvg],
  );

  const working = status.kind === "working";
  const baseName = (loaded?.file.name ?? "graphic").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-").slice(0, 40) || "graphic";
  const ratioLabel = RATIOS.find((r) => r.id === frame.ratio)!.id.replace(":", "x");

  return (
    <div
      className="flex h-dvh flex-col bg-ink-950 text-fog-100"
      onDragOver={(e) => {
        if (!loaded) return;
        e.preventDefault();
        setWindowDrag(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setWindowDrag(false);
      }}
      onDrop={(e) => {
        if (!loaded) return;
        e.preventDefault();
        setWindowDrag(false);
        const f = e.dataTransfer.files?.[0];
        if (f) acceptFile(f);
      }}
    >
      {/* ---- Top bar ---- */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-ink-700 bg-ink-900 px-5">
        <div className="flex items-center gap-3">
          <Logo />
          <div className="leading-tight">
            <h1 className="text-[14px] font-semibold tracking-tight">Picture Graphic Studio</h1>
            <p className="text-[11px] text-fog-500">Pixelated in · clean vector out</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <StatusPill status={status} hasFile={!!loaded} />
          {loaded && (
            <>
              <span className="hidden max-w-[220px] truncate font-mono text-[11.5px] text-fog-500 md:block" title={loaded.file.name}>
                {loaded.file.name} · {loaded.w}×{loaded.h}
              </span>
              <button
                type="button"
                onClick={() => replaceInput.current?.click()}
                className="h-8 rounded-md bg-ink-800 px-3 text-[12.5px] font-medium text-fog-300 ring-1 ring-ink-700 transition hover:text-fog-100 hover:ring-ink-600 focus-visible:outline-2 focus-visible:outline-iris-500"
              >
                Replace image
              </button>
              <input
                ref={replaceInput}
                type="file"
                accept={ACCEPTED_TYPES.join(",")}
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) acceptFile(f);
                  e.target.value = "";
                }}
              />
            </>
          )}
        </div>
      </header>

      {/* ---- Workspace ---- */}
      <div className="flex min-h-0 flex-1">
        <main className="workspace relative flex min-w-0 flex-1 flex-col">
          {working && (
            <div className="absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden bg-iris-500/15">
              <div className="progress-bar h-full w-1/3 bg-iris-400" />
            </div>
          )}

          <div className="relative min-h-0 flex-1">
            {!loaded ? (
              <Dropzone onFile={acceptFile} error={uploadError} />
            ) : (
              <CompareStage
                originalUrl={loaded.url}
                svgUrl={svgUrl}
                geometry={geometry}
                artSize={artSize}
                frame={frame}
                pixelatedBefore={Math.max(loaded.w, loaded.h) < 900}
                dimmed={working}
              />
            )}

            {loaded && status.kind === "error" && (
              <div role="alert" className="absolute left-1/2 top-5 -translate-x-1/2 rounded-lg bg-coral-500/15 px-4 py-2.5 text-[13px] text-coral-500 ring-1 ring-coral-500/30 backdrop-blur">
                {status.message}
              </div>
            )}
            {uploadError && loaded && (
              <div role="alert" className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-lg bg-coral-500/15 px-4 py-2.5 text-[13px] text-coral-500 ring-1 ring-coral-500/30">
                {uploadError}
              </div>
            )}
            {windowDrag && (
              <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-2xl border-2 border-dashed border-iris-400 bg-iris-500/10 text-sm font-medium text-iris-400">
                Drop to replace image
              </div>
            )}
          </div>

          {result && (
            <div className="flex shrink-0 items-center justify-center gap-4 pb-3 font-mono text-[11px] text-fog-500">
              <span>
                {result.sourceWidth}×{result.sourceHeight} px → vector
              </span>
              <Dot />
              <span>{result.palette.length} colors</span>
              <Dot />
              <span>{result.pathCount} shapes</span>
              <Dot />
              <span>{framedSvg ? (new Blob([framedSvg]).size / 1024).toFixed(0) : 0} KB SVG</span>
              <Dot />
              <span>{(result.ms / 1000).toFixed(1)} s</span>
            </div>
          )}
        </main>

        <aside className="w-[340px] shrink-0 overflow-y-auto border-l border-ink-700 bg-ink-850" aria-label="Graphic controls">
          <ControlsPanel
            settings={settings}
            onSettings={(p) => setSettings((s) => ({ ...s, ...p }))}
            frame={frame}
            onFrame={(p) => setFrame((f) => ({ ...f, ...p }))}
            resultPalette={result?.palette ?? []}
          />
        </aside>
      </div>

      {/* ---- Export ---- */}
      <ExportBar
        svg={framedSvg}
        W={geometry?.W ?? 1080}
        H={geometry?.H ?? 1080}
        baseName={baseName}
        ratioLabel={ratioLabel}
        jpegBackground={frame.background}
        disabled={!result || working}
      />
    </div>
  );
}

function Dot() {
  return <span className="h-1 w-1 rounded-full bg-ink-600" />;
}

function StatusPill({ status, hasFile }: { status: ReturnType<typeof useVectorizer>["status"]; hasFile: boolean }) {
  if (!hasFile) return null;
  const map = {
    idle: { text: "Ready", cls: "text-fog-500", dot: "bg-fog-500" },
    working: { text: status.kind === "working" ? STAGE_LABEL[status.stage] + "…" : "", cls: "text-iris-400", dot: "bg-iris-400 animate-pulse" },
    done: { text: "Graphic ready", cls: "text-lagoon-500", dot: "bg-lagoon-500" },
    error: { text: "Needs attention", cls: "text-coral-500", dot: "bg-coral-500" },
  }[status.kind];
  return (
    <span aria-live="polite" className={`flex items-center gap-2 rounded-full bg-ink-800 px-3 py-1 text-[12px] font-medium ring-1 ring-ink-700 ${map.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${map.dot}`} />
      {map.text}
    </span>
  );
}

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden>
      <rect width="30" height="30" rx="8" fill="#7c5cff" />
      <rect x="7" y="9" width="4" height="4" fill="#fff" opacity=".55" />
      <rect x="7" y="13" width="4" height="4" fill="#fff" opacity=".8" />
      <rect x="11" y="13" width="4" height="4" fill="#fff" opacity=".55" />
      <path d="M15 21c0-4.5 3-8 6.5-8 1.6 0 2.5 1 2.5 2.6 0 3.4-3.6 6.4-9 5.4Z" fill="#fff" />
    </svg>
  );
}
