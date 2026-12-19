"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PersonalOrder, type Templates } from "@/components/create/PersonalOrder";
import { cropToFile, type CropRect } from "@/lib/creator/crop";
import { formatBytes, formatMs, safeName } from "@/lib/creator/format";
import type { StudioGraphic } from "@/lib/creator/graphic";
import { useObjectUrl, useSvgUrl } from "@/lib/creator/hooks";
import { validateFile } from "@/lib/creator/intake";
import { localProjectStore, type CreatorProject } from "@/lib/creator/projects";
import type { Sample } from "@/lib/creator/samples";
import { DEFAULT_FRAME, buildFramedSvg, computeFrame, type FrameOptions } from "@/lib/svg/frame";
import { MAX_SOURCE_PIXELS } from "@/lib/vector/decode";
import { readImageSize } from "@/lib/vector/imageSize";
import { PRESETS, sanitizeSettings, settingsEqual } from "@/lib/vector/presets";
import { STAGE_LABEL, type PresetId, type VectorSettings } from "@/lib/vector/types";
import type { LoadedInfo } from "@/lib/vector/protocol";
import { useVectorEngine } from "@/lib/vector/useVectorEngine";
import { AdjustPanel } from "./AdjustPanel";
import { Canvas, type CompareMode, type StageBg, type Tool } from "./Canvas";
import { CropStage } from "./CropStage";
import { EmptyState } from "./EmptyState";
import { DEFAULT_EXPORT, ExportPanel, type ExportState } from "./ExportPanel";
import { FramePanel } from "./FramePanel";
import { IconCrop, IconDownload, IconFrame, IconSliders, IconSpark, IconUpload } from "./icons";
import { Modal } from "./Modal";
import { ProjectsPanel, ShortcutsPanel } from "./Panels";
import { ToolRail, type ToolId } from "./ToolRail";
import { TopBar, type StatusTone } from "./TopBar";
import { Button, Callout, Tabs, cx } from "./ui";

interface Size {
  w: number;
  h: number;
}

/** The picture being worked on. `original` is never modified; `working` is what the engine reads (the original, or a crop of it). */
interface Source {
  id: string;
  name: string;
  original: File;
  originalSize: Size;
  crop: CropRect | null;
  working: File;
  size: Size;
  createdAt: number;
}

type TabId = "adjust" | "canvas" | "export";

const uuid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `p-${Date.now()}-${Math.random().toString(16).slice(2)}`);

async function readSize(file: Blob): Promise<Size> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function makeThumb(url: string, W: number, H: number): Promise<Blob | null> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 360 / Math.max(W, H));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(W * k));
    c.height = Math.max(1, Math.round(H * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
  } catch {
    return null;
  }
}

export function CreatorStudio({ templates }: { templates: Templates }) {
  // ---- what is open ------------------------------------------------------------------------
  const [source, setSource] = useState<Source | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [cropBusy, setCropBusy] = useState(false);

  // ---- choices ---------------------------------------------------------------------------
  const [presetChoice, setPresetChoice] = useState<PresetId | null>(null);
  const [overrides, setOverrides] = useState<Partial<VectorSettings>>({});
  const [frame, setFrame] = useState<FrameOptions>(DEFAULT_FRAME);
  const [exp, setExp] = useState<ExportState>(DEFAULT_EXPORT);

  // ---- view ------------------------------------------------------------------------------
  const [tool, setTool] = useState<ToolId>("move");
  const [mode, setMode] = useState<CompareMode>("slider");
  const [bg, setBg] = useState<StageBg>("checker-light");
  const [guides, setGuides] = useState(false);
  const [tab, setTab] = useState<TabId>("adjust");
  const [focus, setFocus] = useState(false);
  const [sheet, setSheet] = useState(true);
  const [dialog, setDialog] = useState<null | "order" | "projects" | "keys">(null);
  const [dragging, setDragging] = useState(false);

  // ---- projects --------------------------------------------------------------------------
  const [projects, setProjects] = useState<CreatorProject[]>([]);
  const [storeBroken, setStoreBroken] = useState(false);
  const savedFile = useRef<{ id: string; file: Blob } | null>(null);
  useEffect(() => {
    localProjectStore.list().then(setProjects, () => setStoreBroken(true));
  }, []);

  // ---- engine ----------------------------------------------------------------------------
  /** The preset the user chose, or else what the analysis suggests, with their changes on top. Null until there is something to run. */
  const settingsFor = useCallback(
    (info: LoadedInfo | null): VectorSettings | null => {
      const id = presetChoice ?? info?.analysis.suggestedPreset ?? null;
      return id ? sanitizeSettings({ ...PRESETS[id].settings, ...overrides }) : null;
    },
    [presetChoice, overrides],
  );
  const engine = useVectorEngine(source?.working ?? null, settingsFor, 150);
  const suggested: PresetId | null = engine.info?.analysis.suggestedPreset ?? null;
  const settings = useMemo(() => settingsFor(engine.info), [settingsFor, engine.info]);

  const originalUrl = useObjectUrl(source?.original ?? null);
  const croppedUrl = useObjectUrl(source?.crop ? source.working : null);
  const shownUrl = source?.crop ? croppedUrl : originalUrl;

  const result = engine.result;
  const art = useMemo<Size | null>(() => (result ? { w: result.width, h: result.height } : source ? source.size : null), [result, source]);
  const geometry = useMemo(() => (art ? computeFrame(art.w, art.h, frame) : null), [art, frame]);
  const framedSvg = useMemo(() => (result && geometry ? buildFramedSvg(result.inner, geometry, frame) : null), [result, geometry, frame]);
  const vectorUrl = useSvgUrl(framedSvg);

  const effective: PresetId | null = presetChoice ?? suggested;
  const modified = !!settings && !!effective && !settingsEqual(settings, PRESETS[effective].settings);
  const baseName = safeName(source?.name ?? "artwork");

  const graphic = useMemo<StudioGraphic | null>(
    () => (framedSvg && vectorUrl && geometry && !engine.running ? { svg: framedSvg, url: vectorUrl, width: geometry.W, height: geometry.H, baseName, background: frame.background ?? "#FFFFFF" } : null),
    [framedSvg, vectorUrl, geometry, engine.running, baseName, frame.background],
  );

  // ---- opening pictures ------------------------------------------------------------------
  const begin = useCallback((next: Source, restore?: { presetId: PresetId | null; overrides: Partial<VectorSettings>; frame: FrameOptions }) => {
    setSource(next);
    setPresetChoice(restore?.presetId ?? null);
    setOverrides(restore?.overrides ?? {});
    setFrame(restore?.frame ?? DEFAULT_FRAME);
    setTool("move");
    setTab("adjust");
    setSheet(true);
    setNotice(null);
  }, []);

  const accept = useCallback(
    async (file: File) => {
      const problem = validateFile(file);
      if (problem) return setNotice(problem);
      setOpening(true);
      try {
        const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
        const dims = readImageSize(head);
        if (dims && dims.width * dims.height > MAX_SOURCE_PIXELS) {
          return setNotice(`That picture is ${Math.round((dims.width * dims.height) / 1e6)} megapixels — too large to process in a browser. Resize it below ${MAX_SOURCE_PIXELS / 1e6} megapixels and try again.`);
        }
        const size = await readSize(file);
        begin({ id: uuid(), name: file.name.replace(/\.[^.]+$/, "") || "Untitled", original: file, originalSize: size, crop: null, working: file, size, createdAt: Date.now() });
      } catch {
        setNotice("This picture couldn't be opened. It may be damaged, or in a format this browser can't read.");
      } finally {
        setOpening(false);
      }
    },
    [begin],
  );

  const openSample = useCallback(
    async (s: Sample) => {
      setOpening(true);
      try {
        await accept(await s.make());
      } catch {
        setNotice("Couldn't make the sample picture.");
        setOpening(false);
      }
    },
    [accept],
  );

  const openProject = useCallback(
    async (id: string) => {
      setDialog(null);
      setOpening(true);
      try {
        const loaded = await localProjectStore.load(id);
        if (!loaded) return setNotice("That project could not be found any more.");
        const { project, file } = loaded;
        const originalSize = await readSize(file);
        let working: File = file;
        let size = originalSize;
        if (project.crop) {
          const url = URL.createObjectURL(file);
          try {
            working = await cropToFile(url, project.crop, `${safeName(project.name)}-crop.png`);
            size = { w: Math.round(project.crop.w), h: Math.round(project.crop.h) };
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        savedFile.current = { id: project.id, file };
        begin({ id: project.id, name: project.name, original: file, originalSize, crop: project.crop, working, size, createdAt: project.createdAt }, { presetId: project.presetId, overrides: project.overrides, frame: project.frame });
      } catch {
        setNotice("That project couldn't be opened.");
      } finally {
        setOpening(false);
      }
    },
    [begin],
  );

  const removeProject = useCallback(async (id: string) => {
    try {
      await localProjectStore.remove(id);
      setProjects(await localProjectStore.list());
    } catch {
      setStoreBroken(true);
    }
  }, []);

  const closeProject = useCallback(() => {
    setSource(null);
    setPresetChoice(null);
    setOverrides({});
    setTool("move");
    setDialog(null);
  }, []);

  // paste a picture
  useEffect(() => {
    const on = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
      const f = item?.getAsFile();
      if (f) void accept(new File([f], `pasted-${Date.now()}.${f.type.split("/")[1] || "png"}`, { type: f.type }));
    };
    window.addEventListener("paste", on);
    return () => window.removeEventListener("paste", on);
  }, [accept]);

  // ---- cropping ---------------------------------------------------------------------------
  const applyCrop = useCallback(
    async (rect: CropRect) => {
      if (!source || !originalUrl) return;
      setCropBusy(true);
      try {
        const working = await cropToFile(originalUrl, rect, `${safeName(source.name)}-crop.png`);
        setSource((s) => (s ? { ...s, crop: rect, working, size: { w: Math.round(rect.w), h: Math.round(rect.h) } } : s));
        setTool("move");
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "The crop failed.");
      } finally {
        setCropBusy(false);
      }
    },
    [source, originalUrl],
  );
  const clearCrop = useCallback(() => {
    setSource((s) => (s ? { ...s, crop: null, working: s.original, size: s.originalSize } : s));
    setTool("move");
  }, []);

  // ---- autosave ---------------------------------------------------------------------------
  useEffect(() => {
    if (!source || !result || engine.running || !vectorUrl || !geometry) return;
    const t = setTimeout(async () => {
      try {
        const thumb = await makeThumb(vectorUrl, geometry.W, geometry.H);
        const needFile = savedFile.current?.id !== source.id || savedFile.current.file !== source.original;
        await localProjectStore.save(
          {
            schema: 1,
            id: source.id,
            name: source.name,
            createdAt: source.createdAt,
            updatedAt: Date.now(),
            source: { name: source.original.name, type: source.original.type, width: source.originalSize.w, height: source.originalSize.h, bytes: source.original.size },
            crop: source.crop,
            presetId: presetChoice,
            overrides,
            frame,
            thumb,
            summary: { shapes: result.stats.shapes, colors: result.stats.colors, kind: result.analysis?.kind ?? PRESETS[effective ?? "flat"].label },
          },
          needFile ? source.original : undefined,
        );
        savedFile.current = { id: source.id, file: source.original };
        setProjects(await localProjectStore.list());
      } catch {
        setStoreBroken(true);
      }
    }, 1600);
    return () => clearTimeout(t);
  }, [source, result, engine.running, vectorUrl, geometry, presetChoice, overrides, frame, effective]);

  // ---- keyboard ---------------------------------------------------------------------------
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || dialog) return;
      const k = e.key;
      if (k === "?") return setDialog("keys");
      if (!source) return;
      if (k === "h") setTool("move");
      else if (k === "i") setTool((c) => (c === "inspect" ? "move" : "inspect"));
      else if (k === "c") setTool((c) => (c === "crop" ? "move" : "crop"));
      else if (k === "s" && vectorUrl) setMode("slider");
      else if (k === "d" && vectorUrl) setMode("side");
      else if (k === "o") setMode("original");
      else if (k === "v" && vectorUrl) setMode("vector");
      else if (k === "f") setFocus((f) => !f);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [source, dialog, vectorUrl]);

  // ---- status -----------------------------------------------------------------------------
  const status = useMemo<{ tone: StatusTone; text: string } | null>(() => {
    if (!source) return null;
    if (engine.phase === "error") return { tone: "err", text: "Couldn't open this picture" };
    if (engine.phase === "loading") return { tone: "work", text: `${engine.stage ? STAGE_LABEL[engine.stage] : "Reading picture"}…` };
    if (engine.error) return { tone: "err", text: "Needs attention" };
    if (engine.running) return { tone: "work", text: `${engine.stage ? STAGE_LABEL[engine.stage] : "Working"}…` };
    if (result) return { tone: "ok", text: "Vector ready" };
    return { tone: "work", text: "Preparing…" };
  }, [source, engine.phase, engine.stage, engine.error, engine.running, result]);

  const svgBytes = useMemo(() => (framedSvg ? new Blob([framedSvg]).size : 0), [framedSvg]);
  const goExport = () => {
    setFocus(false);
    setTab("export");
    setSheet(true);
  };

  // ---- render -----------------------------------------------------------------------------
  const inspectorVisible = !!source && !focus;
  const showCanvas = !!source && !!geometry && !!shownUrl && !!art;

  return (
    <div
      className="cs relative flex h-dvh w-full flex-col overflow-hidden"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        setDragging(false);
        void accept(e.dataTransfer.files[0]);
      }}
    >
      <TopBar
        fileName={source ? `${source.name}${source.crop ? " (cropped)" : ""}` : null}
        dims={source ? `${source.size.w} × ${source.size.h}` : null}
        status={status}
        hasSource={!!source}
        focus={focus}
        onFocus={() => setFocus((f) => !f)}
        onOpenFile={(f) => void accept(f)}
        onProjects={() => setDialog("projects")}
        onShortcuts={() => setDialog("keys")}
        onExport={goExport}
        canExport={!!result}
      />

      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {source && !focus && (
          <nav aria-label="Tools" className="cs-glass cs-panel z-20 hidden shrink-0 rounded-none border-y-0 border-l-0 p-2 lg:block">
            <ToolRail tool={tool} onTool={(t) => setTool((c) => (c === t && t !== "move" ? "move" : t))} orientation="vertical" disabled={!showCanvas} />
          </nav>
        )}

        <main id="studio-main" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {source && <h1 className="sr-only">Creator Studio — {source.name}</h1>}
          {source && (
            <div className="cs-glass cs-panel z-20 shrink-0 rounded-none border-x-0 border-t-0 lg:hidden">
              <ToolRail tool={tool} onTool={(t) => setTool((c) => (c === t && t !== "move" ? "move" : t))} orientation="horizontal" disabled={!showCanvas} />
            </div>
          )}

          <div className="relative min-h-0 flex-1">
            {!source ? (
              <EmptyState onFile={(f) => void accept(f)} onSample={(s) => void openSample(s)} recents={projects} onOpen={(id) => void openProject(id)} error={notice} busy={opening} />
            ) : engine.phase === "error" ? (
              <LoadError message={engine.error?.message ?? "This picture couldn't be opened."} onRetry={engine.retry} onNew={closeProject} />
            ) : tool === "crop" && originalUrl ? (
              <CropStage url={originalUrl} src={source.originalSize} initial={source.crop} busy={cropBusy} onApply={(r) => void applyCrop(r)} onCancel={() => setTool("move")} onClear={clearCrop} />
            ) : showCanvas ? (
              <Canvas
                originalUrl={shownUrl}
                src={art}
                vectorUrl={vectorUrl}
                geometry={geometry}
                frame={frame}
                mode={mode}
                onMode={setMode}
                bg={bg}
                onBg={setBg}
                tool={tool === "inspect" ? "inspect" : ("move" as Tool)}
                guides={guides}
                running={engine.running || engine.phase === "loading" || (!result && !engine.error)}
                stage={engine.stage}
                first={!result}
              />
            ) : (
              <div className="flex h-full items-center justify-center">
                <span className="cs-spinner text-cs-violet" />
              </div>
            )}

            {source && engine.error && engine.phase !== "error" && (
              <div className="pointer-events-none absolute inset-x-3 top-16 z-30 mx-auto max-w-md">
                <div className="pointer-events-auto">
                  <Callout tone="error" title="The engine hit a problem">
                    {engine.error.message}
                  </Callout>
                </div>
              </div>
            )}
            {source && notice && (
              <div className="pointer-events-none absolute inset-x-3 bottom-16 z-30 mx-auto max-w-md">
                <div className="pointer-events-auto">
                  <Callout
                    tone="error"
                    action={
                      <Button variant="ghost" className="!h-7 !px-2 text-[12px]" onClick={() => setNotice(null)}>
                        Dismiss
                      </Button>
                    }
                  >
                    {notice}
                  </Callout>
                </div>
              </div>
            )}
            {dragging && source && (
              <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-3xl border-2 border-dashed border-cs-violet bg-cs-violet/15 font-display text-lg font-bold backdrop-blur-sm">
                <span className="flex items-center gap-2">
                  <IconUpload /> Drop to replace the picture
                </span>
              </div>
            )}
          </div>

          {source && result && !focus && (
            <footer className="cs-num hidden shrink-0 items-center gap-x-4 border-t border-cs-line bg-ink/[0.03] px-4 py-1.5 font-mono text-[11.5px] text-cs-muted md:flex">
              <span>{result.stats.colors} colours</span>
              <span>{result.stats.shapes.toLocaleString("en")} shapes</span>
              <span>{result.stats.nodes.toLocaleString("en")} points</span>
              <span>{formatBytes(svgBytes)} SVG</span>
              <span>{formatMs(result.ms)}</span>
              <span className="ml-auto">{result.settings.engine === "classic" ? "Classic engine" : "Studio engine"}</span>
            </footer>
          )}
        </main>

        {inspectorVisible && (
          <aside
            aria-label="Controls"
            className={cx(
              "cs-glass cs-panel z-20 flex shrink-0 flex-col rounded-none border-x-0 border-b-0 transition-[height] duration-300 lg:h-auto lg:w-[22.5rem] lg:border-y-0 lg:border-r-0",
              sheet ? "h-[46dvh]" : "h-[3.75rem]",
            )}
          >
            <div className="shrink-0 border-b border-cs-line p-2.5">
              <button type="button" onClick={() => setSheet((s) => !s)} aria-expanded={sheet} aria-label={sheet ? "Collapse the controls" : "Expand the controls"} className="group -mt-1.5 mx-auto mb-0.5 flex h-6 w-24 items-center justify-center lg:hidden">
                <span className="block h-1.5 w-10 rounded-full bg-ink/20 transition-colors group-hover:bg-ink/35 group-active:bg-ink/45" />
              </button>
              <Tabs<TabId>
                label="Studio panels"
                idPrefix="studio"
                value={tab}
                onChange={(t) => {
                  setTab(t);
                  setSheet(true);
                }}
                tabs={[
                  { id: "adjust", label: "Adjust", icon: <IconSliders size={15} /> },
                  { id: "canvas", label: "Canvas", icon: <IconFrame size={15} /> },
                  { id: "export", label: "Export", icon: <IconDownload size={15} /> },
                ]}
              />
            </div>
            <div role="tabpanel" id={`studio-panel-${tab}`} aria-labelledby={`studio-tab-${tab}`} className="cs-scroll min-h-0 flex-1 overflow-y-auto">
              {tab === "adjust" &&
                (settings ? (
                  <AdjustPanel
                    settings={settings}
                    presetId={presetChoice}
                    suggested={suggested}
                    analysis={engine.info?.analysis ?? null}
                    modified={modified}
                    resultPalette={result?.palette ?? []}
                    workingSize={result ? { w: result.stats.workingWidth, h: result.stats.workingHeight } : null}
                    warnings={result?.warnings ?? []}
                    onPreset={(id) => {
                      setPresetChoice(id);
                      setOverrides({});
                    }}
                    onChange={(patch) => setOverrides((o) => ({ ...o, ...patch }))}
                    onReset={() => setOverrides({})}
                  />
                ) : (
                  <AdjustSkeleton />
                ))}
              {tab === "canvas" && art && <FramePanel frame={frame} onFrame={(p) => setFrame((f) => ({ ...f, ...p }))} art={art} guides={guides} onGuides={setGuides} />}
              {tab === "export" && geometry && (
                <ExportPanel
                  svg={framedSvg}
                  vectorUrl={vectorUrl}
                  W={geometry.W}
                  H={geometry.H}
                  baseName={baseName}
                  frame={frame}
                  state={exp}
                  onState={(p) => setExp((s) => ({ ...s, ...p }))}
                  busyEngine={engine.running || !result}
                  onOrder={() => setDialog("order")}
                  onEditBackdrop={() => setTab("canvas")}
                />
              )}
            </div>
          </aside>
        )}
      </div>

      <Modal open={dialog === "projects"} onClose={() => setDialog(null)} title="Projects" variant="drawer">
        <ProjectsPanel projects={projects} current={source?.id ?? null} onOpen={(id) => void openProject(id)} onRemove={(id) => void removeProject(id)} onNew={closeProject} unavailable={storeBroken} />
      </Modal>
      <Modal open={dialog === "keys"} onClose={() => setDialog(null)} title="Keyboard shortcuts" width="30rem">
        <ShortcutsPanel />
      </Modal>
      <Modal open={dialog === "order"} onClose={() => setDialog(null)} title="Order a personalised print" width="62rem" light>
        <PersonalOrder graphic={graphic} templates={templates} embedded />
      </Modal>
    </div>
  );
}

function LoadError({ message, onRetry, onNew }: { message: string; onRetry: () => void; onNew: () => void }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="cs-glass cs-rise max-w-md rounded-3xl p-7 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-cs-err/15 text-cs-err">
          <IconCrop size={22} />
        </span>
        <h2 className="mt-4 font-display text-xl font-extrabold tracking-tight">We couldn&apos;t open this picture</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-cs-muted">{message}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="primary" onClick={onNew}>
            Choose another
          </Button>
        </div>
      </div>
    </div>
  );
}

function AdjustSkeleton() {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-label="Analysing your picture">
      <div className="flex items-center gap-2 text-[12.5px] text-cs-muted">
        <IconSpark size={15} /> Analysing your picture…
      </div>
      {[64, 80, 48, 48, 48, 48].map((h, i) => (
        <div key={i} className="animate-pulse rounded-2xl bg-ink/[0.05]" style={{ height: h, animationDelay: `${i * 90}ms` }} />
      ))}
    </div>
  );
}
