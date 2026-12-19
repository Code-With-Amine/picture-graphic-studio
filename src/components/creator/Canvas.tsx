"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useElementSize } from "@/lib/creator/hooks";
import type { FrameGeometry, FrameOptions } from "@/lib/svg/frame";
import { deltaE, rgbToHex, rgbToOklab } from "@/lib/vector/color";

const LAB_A = new Float64Array(3);
const LAB_B = new Float64Array(3);
import { STAGE_LABEL, type Stage } from "@/lib/vector/types";
import { IconActual, IconCheckerboard, IconExitFullscreen, IconFit, IconFullscreen, IconImage, IconPen, IconSlider, IconSplit, IconZoomIn, IconZoomOut } from "./icons";
import { IconButton, cx } from "./ui";

export type CompareMode = "slider" | "side" | "original" | "vector";
export type StageBg = "checker" | "checker-light" | "white" | "cream" | "charcoal" | "black";
export type Tool = "move" | "inspect";

const BG: Record<StageBg, { label: string; css: CSSProperties; cls?: string }> = {
  checker: { label: "Dark checkerboard", css: {}, cls: "cs-checker-dark" },
  "checker-light": { label: "Light checkerboard", css: {}, cls: "cs-checker-light" },
  white: { label: "White", css: { background: "#ffffff" } },
  cream: { label: "Cream", css: { background: "#f5f1e8" } },
  charcoal: { label: "Charcoal", css: { background: "#17191e" } },
  black: { label: "Black", css: { background: "#000000" } },
};
const BG_ORDER: StageBg[] = ["checker-light", "checker", "white", "cream", "charcoal", "black"];

/** Pipeline stages in order, for the progress stepper. */
const STEPS: Stage[] = ["decode", "analyze", "prepare", "colors", "segment", "clean", "topology", "curves", "svg"];

interface View {
  mode: "fit" | "free";
  z: number;
  x: number;
  y: number;
}

const PAD = 36;
interface Box {
  width: number;
  height: number;
}

function layout(v: View, box: Box, W: number, H: number) {
  const fit = Math.max(0.0001, Math.min((box.width - PAD * 2) / W, (box.height - PAD * 2) / H));
  const scale = v.mode === "fit" ? fit : v.z;
  const cx = box.width / 2 + (v.mode === "free" ? v.x : 0);
  const cy = box.height / 2 + (v.mode === "free" ? v.y : 0);
  return { fit, scale, left: cx - (W * scale) / 2, top: cy - (H * scale) / 2, w: W * scale, h: H * scale };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type Sample = { x: number; y: number; orig: [number, number, number, number] | null; vec: [number, number, number, number] | null; de: number | null; cx: number; cy: number };

/** Reads colours under the cursor from a copy of the picture and a render of the vector. Built on first use. */
function useSampler(enabled: boolean, originalUrl: string, vectorUrl: string | null, src: { w: number; h: number }, W: number, H: number) {
  const data = useRef<{ o: ImageData | null; v: ImageData | null }>({ o: null, v: null });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let dead = false;
    const load = (url: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = url;
      });
    const grab = (img: HTMLImageElement, w: number, h: number, smooth: boolean) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.imageSmoothingEnabled = smooth;
      g.drawImage(img, 0, 0, w, h);
      return g.getImageData(0, 0, w, h);
    };
    (async () => {
      try {
        const ko = Math.min(1, Math.sqrt(16e6 / (src.w * src.h)));
        const o = grab(await load(originalUrl), Math.max(1, Math.round(src.w * ko)), Math.max(1, Math.round(src.h * ko)), false);
        let v: ImageData | null = null;
        if (vectorUrl) {
          const kv = Math.min(1, Math.sqrt(8e6 / (W * H)));
          v = grab(await load(vectorUrl), Math.max(1, Math.round(W * kv)), Math.max(1, Math.round(H * kv)), true);
        }
        if (!dead) {
          data.current = { o, v };
          setReady(true);
        }
      } catch {
        /* the readout simply stays empty */
      }
    })();
    return () => {
      dead = true;
    };
  }, [enabled, originalUrl, vectorUrl, src.w, src.h, W, H]);

  return useCallback(
    (fx: number, fy: number, ax: number, ay: number): Omit<Sample, "cx" | "cy"> | null => {
      if (!ready) return null;
      const { o, v } = data.current;
      const px = (im: ImageData, x: number, y: number, W2: number, H2: number): [number, number, number, number] | null => {
        const ix = Math.floor((x / W2) * im.width);
        const iy = Math.floor((y / H2) * im.height);
        if (ix < 0 || iy < 0 || ix >= im.width || iy >= im.height) return null;
        const k = (iy * im.width + ix) * 4;
        return [im.data[k], im.data[k + 1], im.data[k + 2], im.data[k + 3]];
      };
      const orig = o ? px(o, ax, ay, src.w, src.h) : null;
      const vec = v ? px(v, fx, fy, W, H) : null;
      let de: number | null = null;
      if (orig && vec && orig[3] > 200 && vec[3] > 200) {
        rgbToOklab(orig[0], orig[1], orig[2], LAB_A, 0);
        rgbToOklab(vec[0], vec[1], vec[2], LAB_B, 0);
        de = deltaE(LAB_A, 0, LAB_B, 0);
      }
      return { x: Math.floor(ax), y: Math.floor(ay), orig, vec, de };
    },
    [ready, src.w, src.h, W, H],
  );
}

export interface CanvasProps {
  originalUrl: string;
  src: { w: number; h: number };
  vectorUrl: string | null;
  geometry: FrameGeometry;
  frame: FrameOptions;
  mode: CompareMode;
  onMode: (m: CompareMode) => void;
  bg: StageBg;
  onBg: (b: StageBg) => void;
  tool: Tool;
  guides: boolean;
  running: boolean;
  stage: Stage | null;
  /** No result yet for this picture. */
  first: boolean;
  /** Sits above the stage: crop bar, notices. */
  children?: React.ReactNode;
}

export function Canvas(p: CanvasProps) {
  const { geometry: g, src } = p;
  const W = g.W;
  const H = g.H;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ mode: "fit", z: 1, x: 0, y: 0 });
  const [pos, setPos] = useState(0.5);
  const [fullscreen, setFullscreen] = useState(false);
  const [bgOpen, setBgOpen] = useState(false);
  const [readout, setReadout] = useState<Sample | null>(null);
  const boxRef = useRef<Box>({ width: 1, height: 1 });
  const [paneBox, setPaneBox] = useState<Box>({ width: 1, height: 1 });
  const onBox = useCallback((b: Box) => {
    boxRef.current = b;
    setPaneBox(b);
  }, []);
  /** A pane that is not the measuring one tells the canvas its own size just before it zooms or pans. */
  const syncBox = useCallback((b: Box) => {
    boxRef.current = b;
  }, []);

  const mode: CompareMode = p.vectorUrl ? p.mode : "original";
  const sample = useSampler(p.tool === "inspect", p.originalUrl, p.vectorUrl, src, W, H);

  // Zoom limits and the actions every pane shares.
  const limits = useCallback(() => {
    const L = layout({ mode: "fit", z: 1, x: 0, y: 0 }, boxRef.current, W, H);
    return { min: Math.min(L.fit * 0.2, 0.05), max: Math.max(L.fit * 2, Math.min(40, 20000 / Math.max(W, H))) };
  }, [W, H]);

  const zoomAt = useCallback(
    (factor: number, ax: number, ay: number) => {
      setView((v) => {
        const b = boxRef.current;
        const L = layout(v, b, W, H);
        const lim = limits();
        const z = clamp(L.scale * factor, lim.min, lim.max);
        const k = z / L.scale;
        return { mode: "free", z, x: ax + (L.left + L.w / 2 - ax) * k - b.width / 2, y: ay + (L.top + L.h / 2 - ay) * k - b.height / 2 };
      });
    },
    [W, H, limits],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      setView((v) => {
        const b = boxRef.current;
        const L = layout(v, b, W, H);
        const keep = 90;
        const cx = clamp(L.left + L.w / 2 + dx, keep - L.w / 2, b.width - keep + L.w / 2);
        const cy = clamp(L.top + L.h / 2 + dy, keep - L.h / 2, b.height - keep + L.h / 2);
        return { mode: "free", z: L.scale, x: cx - b.width / 2, y: cy - b.height / 2 };
      });
    },
    [W, H],
  );

  const fit = useCallback(() => setView({ mode: "fit", z: 1, x: 0, y: 0 }), []);
  const actual = useCallback(
    (ax?: number, ay?: number) => {
      const b = boxRef.current;
      const target = 1 / g.s; // one picture pixel = one screen pixel
      setView((v) => {
        const L = layout(v, b, W, H);
        const x = ax ?? b.width / 2;
        const y = ay ?? b.height / 2;
        const k = target / L.scale;
        return { mode: "free", z: target, x: x + (L.left + L.w / 2 - x) * k - b.width / 2, y: y + (L.top + L.h / 2 - y) * k - b.height / 2 };
      });
    },
    [W, H, g.s],
  );
  const zoomCentre = useCallback((f: number) => zoomAt(f, boxRef.current.width / 2, boxRef.current.height / 2), [zoomAt]);

  // A different canvas shape starts fitted.
  const shape = `${W}x${H}`;
  const [lastShape, setLastShape] = useState(shape);
  if (shape !== lastShape) {
    setLastShape(shape);
    setView({ mode: "fit", z: 1, x: 0, y: 0 });
  }

  // Shortcuts that belong to the view.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "0") fit();
      else if (e.key === "1") actual();
      else if (e.key === "+" || e.key === "=") zoomCentre(1.25);
      else if (e.key === "-" || e.key === "_") zoomCentre(0.8);
      else if (e.key === "F") toggleFullscreen();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [fit, actual, zoomCentre]);

  useEffect(() => {
    const on = () => setFullscreen(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current?.requestFullscreen?.();
  }

  const stepIndex = p.stage ? Math.max(0, STEPS.indexOf(p.stage)) : 0;
  const sharedPane = { W, H, g, src, frame: p.frame, bg: p.bg, view, zoomAt, panBy, actual, fit, syncBox, onBox, tool: p.tool, guides: p.guides, running: p.running, originalUrl: p.originalUrl, vectorUrl: p.vectorUrl, sample, setReadout, readout };

  return (
    <div ref={wrapRef} className="relative flex h-full min-h-0 w-full flex-col bg-cs-sunken">
      {p.running && <div className="cs-progress absolute inset-x-0 top-0 z-30" role="progressbar" aria-label="Processing" />}
      {p.children}

      <div className="relative flex min-h-0 flex-1">
        {mode === "side" ? (
          <>
            <Pane {...sharedPane} role="original" label="Original" measure />
            <div className="w-px shrink-0 bg-cs-line-strong" />
            <Pane {...sharedPane} role="vector" label="Vector" />
          </>
        ) : (
          <Pane {...sharedPane} role={mode === "slider" ? "slider" : mode} pos={pos} onPos={setPos} measure label={mode === "original" ? "Original" : mode === "vector" ? "Vector" : undefined} />
        )}

        {/* Floating controls */}
        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
          <div className="cs-glass pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1">
            {(
              [
                ["slider", "Slide to compare", "S", <IconSlider key="a" />],
                ["side", "Side by side", "D", <IconSplit key="b" />],
                ["original", "Original only", "O", <IconImage key="c" />],
                ["vector", "Vector only", "V", <IconPen key="d" />],
              ] as const
            ).map(([id, label, key, icon]) => (
              <IconButton key={id} label={label} shortcut={key} side="bottom" active={mode === id} disabled={!p.vectorUrl && id !== "original"} onClick={() => p.onMode(id)}>
                {icon}
              </IconButton>
            ))}
            <span className="mx-1 h-5 w-px bg-cs-line-strong" aria-hidden="true" />
            <div className="relative">
              <IconButton label="Background" tip="Preview background" side="bottom" active={bgOpen} aria-haspopup="menu" aria-expanded={bgOpen} onClick={() => setBgOpen((o) => !o)}>
                <IconCheckerboard />
              </IconButton>
              {bgOpen && (
                <div role="menu" aria-label="Preview background" className="cs-glass absolute left-1/2 top-[calc(100%+8px)] z-40 w-44 -translate-x-1/2 rounded-xl p-1.5">
                  {BG_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={p.bg === id}
                      onClick={() => {
                        p.onBg(id);
                        setBgOpen(false);
                      }}
                      className={cx("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition-colors hover:bg-ink/[0.07]", p.bg === id && "bg-ink/[0.08] font-semibold")}
                    >
                      <span className={cx("size-5 rounded-md ring-1 ring-ink/20", BG[id].cls)} style={{ ...BG[id].css, ...(BG[id].cls ? { ["--t" as string]: "8px" } : {}) } as CSSProperties} />
                      {BG[id].label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="pointer-events-none absolute bottom-3 right-3 z-20">
          <div className="cs-glass pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1">
            <IconButton label="Zoom out" shortcut="−" onClick={() => zoomCentre(0.8)}>
              <IconZoomOut />
            </IconButton>
            <button type="button" onClick={fit} title="Fit to screen" className="cs-num h-9 min-w-[3.6rem] rounded-xl px-1 text-center font-mono text-[12px] text-cs-muted transition-colors hover:bg-ink/[0.07] hover:text-cs-text">
              <ZoomLabel view={view} box={paneBox} W={W} H={H} s={g.s} />
            </button>
            <IconButton label="Zoom in" shortcut="+" onClick={() => zoomCentre(1.25)}>
              <IconZoomIn />
            </IconButton>
            <span className="mx-1 h-5 w-px bg-cs-line-strong" aria-hidden="true" />
            <IconButton label="Fit to screen" shortcut="0" active={view.mode === "fit"} onClick={fit}>
              <IconFit />
            </IconButton>
            <IconButton label="Actual pixels" tip="100% — one picture pixel per screen pixel" shortcut="1" onClick={() => actual()}>
              <IconActual />
            </IconButton>
            <IconButton label={fullscreen ? "Exit full screen" : "Full screen"} shortcut="⇧F" onClick={toggleFullscreen}>
              {fullscreen ? <IconExitFullscreen /> : <IconFullscreen />}
            </IconButton>
          </div>
        </div>

        {/* Processing */}
        {p.running && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 max-w-[calc(100%-1.5rem)] sm:bottom-4 sm:left-4">
            <div className="cs-glass flex items-center gap-3 rounded-2xl px-3.5 py-2.5" role="status" aria-live="polite">
              <span className="cs-spinner text-cs-violet" />
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold">{p.stage ? STAGE_LABEL[p.stage] : "Working"}…</p>
                <div className="mt-1.5 flex gap-1" aria-hidden="true">
                  {STEPS.map((s, i) => (
                    <span key={s} className={cx("h-1 w-4 rounded-full transition-colors duration-300", i < stepIndex ? "bg-cs-violet" : i === stepIndex ? "animate-pulse bg-cs-sky" : "bg-ink/15")} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
        {p.first && p.running && <p className="pointer-events-none absolute inset-x-0 bottom-20 z-10 hidden text-center text-[12.5px] text-cs-muted sm:block">Your picture is being analysed — this takes a few seconds the first time.</p>}
      </div>
    </div>
  );
}

function ZoomLabel({ view, box, W, H, s }: { view: View; box: Box; W: number; H: number; s: number }) {
  const L = layout(view, box, W, H);
  // percent of the picture's own pixels
  return <>{Math.round(L.scale * s * 100)}%</>;
}

interface PaneProps {
  role: "original" | "vector" | "slider";
  label?: string;
  measure?: boolean;
  pos?: number;
  onPos?: (p: number) => void;
  W: number;
  H: number;
  g: FrameGeometry;
  src: { w: number; h: number };
  frame: FrameOptions;
  bg: StageBg;
  view: View;
  zoomAt: (f: number, x: number, y: number) => void;
  panBy: (dx: number, dy: number) => void;
  actual: (x?: number, y?: number) => void;
  fit: () => void;
  syncBox: (b: Box) => void;
  onBox: (b: Box) => void;
  tool: Tool;
  guides: boolean;
  running: boolean;
  originalUrl: string;
  vectorUrl: string | null;
  sample: ReturnType<typeof useSampler>;
  setReadout: (s: Sample | null) => void;
  readout: Sample | null;
}

function Pane(p: PaneProps) {
  const { W, H, g, src, role, view } = p;
  const [ref, box, el] = useElementSize<HTMLDivElement>();
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const [grabbing, setGrabbing] = useState(false);
  const [hover, setHover] = useState(false);
  const raf = useRef(0);

  const { onBox, measure } = p;
  useEffect(() => {
    if (measure) onBox(box);
  }, [box, measure, onBox]);

  const L = useMemo(() => layout(view, box, W, H), [view, box, W, H]);

  // wheel zooms around the cursor (a non-passive listener, so the page never scrolls instead)
  const zoomAtRef = useRef(p.zoomAt);
  const panByRef = useRef(p.panBy);
  const measureRef = useRef(p.measure);
  const syncBoxRef = useRef(p.syncBox);
  useEffect(() => {
    zoomAtRef.current = p.zoomAt;
    panByRef.current = p.panBy;
    measureRef.current = p.measure;
    syncBoxRef.current = p.syncBox;
  });
  useEffect(() => {
    if (!el) return;
    const on = (e: WheelEvent) => {
      e.preventDefault();
      if (!measureRef.current) syncBoxRef.current({ width: el.clientWidth, height: el.clientHeight });
      const r = el.getBoundingClientRect();
      if (e.shiftKey) {
        panByRef.current(-(e.deltaY || e.deltaX), 0);
        return;
      }
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAtRef.current(Math.exp(-d * (e.ctrlKey ? 0.012 : 0.0018)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, [el]);

  const pinch = useRef<number | null>(null);
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    if (!p.measure) p.syncBox({ width: box.width, height: box.height });
    el?.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGrabbing(true);
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const move = (e: ReactPointerEvent) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev) {
      // pointerenter is not sent when a pane appears under a motionless cursor, so moving over it also counts as hovering
      if (!hover && e.pointerType === "mouse") setHover(true);
      if (p.tool === "inspect" && el) inspect(e);
      return;
    }
    const cur = { x: e.clientX, y: e.clientY };
    pts.current.set(e.pointerId, cur);
    if (pts.current.size === 1) p.panBy(cur.x - prev.x, cur.y - prev.y);
    else if (pts.current.size === 2 && el) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current && d > 0) {
        const r = el.getBoundingClientRect();
        p.zoomAt(d / pinch.current, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      }
      pinch.current = d;
    }
  };
  const up = (e: ReactPointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    if (pts.current.size === 0) setGrabbing(false);
  };

  function inspect(e: ReactPointerEvent) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const fx = (mx - L.left) / L.scale;
      const fy = (my - L.top) / L.scale;
      const ax = (fx - g.tx) / g.s;
      const ay = (fy - g.ty) / g.s;
      if (fx < 0 || fy < 0 || fx >= W || fy >= H) return p.setReadout(null);
      const s = p.sample(fx, fy, ax, ay);
      p.setReadout(s ? { ...s, cx: mx, cy: my } : null);
    });
  }

  // geometry of the original inside the board
  const art: CSSProperties = { left: g.tx * L.scale, top: g.ty * L.scale, width: src.w * g.s * L.scale, height: src.h * g.s * L.scale };
  const pixelated = g.s * L.scale > 2.5;
  const boardBg = BG[p.bg];
  const dividerX = (p.pos ?? 0.5) * box.width;
  const clipRight = clamp(L.w - (dividerX - L.left), 0, L.w);
  // the divider's line follows the picture's top and bottom edges (clamped to what is visible) instead of cutting across the empty stage
  const dividerTop = clamp(L.top, 0, box.height);
  const dividerBottom = Math.max(dividerTop + 1, clamp(L.top + L.h, 0, box.height));
  const showOriginal = role === "original" || role === "slider";
  const showVector = role === "vector" || role === "slider";
  const insetPx = Math.min(W, H) * 0.05 * L.scale;

  return (
    <div
      ref={ref}
      className="cs-stage relative min-w-0 flex-1 touch-none select-none overflow-hidden"
      style={{ cursor: p.tool === "inspect" ? "crosshair" : grabbing ? "grabbing" : "grab" }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => {
        setHover(false);
        p.setReadout(null);
      }}
      onDoubleClick={(e) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (L.scale * g.s < 0.99) p.actual(e.clientX - r.left, e.clientY - r.top);
        else p.fit();
      }}
    >
      {box.width > 0 && (
        <div className={cx("cs-board absolute left-0 top-0 overflow-hidden", boardBg.cls)} style={{ ...boardBg.css, width: L.w, height: L.h, transform: `translate3d(${L.left}px, ${L.top}px, 0)`, ...(boardBg.cls ? { ["--t" as string]: `${Math.max(8, Math.min(20, L.scale * 18))}px` } : {}) } as CSSProperties}>
          {showVector && p.vectorUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.vectorUrl} alt="Vector result" draggable={false} className={cx("pointer-events-none absolute inset-0 size-full max-w-none transition-opacity duration-300", p.running && "opacity-60")} />
          )}
          {showOriginal && (
            <div className="absolute inset-0" style={role === "slider" ? { clipPath: `inset(0 ${clipRight}px 0 0)` } : undefined}>
              {p.frame.background && <div className="absolute inset-0" style={{ background: p.frame.background }} />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.originalUrl} alt="Original picture" draggable={false} className="pointer-events-none absolute max-w-none" style={{ ...art, imageRendering: pixelated ? "pixelated" : "auto" }} />
            </div>
          )}
          {p.guides && <div className="pointer-events-none absolute border border-dashed border-cs-gold/90" style={{ inset: insetPx, boxShadow: "0 0 0 1px rgb(0 0 0 / 0.35)" }} />}
          {p.running && <div className="cs-scanbar" />}
        </div>
      )}

      {/* the slider's divider lives in screen space, so it stays put while the picture moves */}
      {role === "slider" && p.onPos && box.width > 0 && <Divider x={dividerX} width={box.width} top={dividerTop} height={dividerBottom - dividerTop} onPos={p.onPos} />}

      {p.label && (
        <span className={cx("pointer-events-none absolute top-14 z-10 rounded-full border border-cs-line bg-cs-raised/85 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-cs-text shadow-sm backdrop-blur sm:top-3", role === "vector" ? "right-3" : "left-3")}>{p.label}</span>
      )}
      {role === "slider" && box.width > 0 && (
        <>
          <span className="pointer-events-none absolute left-3 top-14 z-10 rounded-full border border-cs-line bg-cs-raised/85 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-cs-text shadow-sm backdrop-blur sm:top-3" style={{ opacity: dividerX > 110 ? 1 : 0 }}>
            Original
          </span>
          <span className="pointer-events-none absolute right-3 top-14 z-10 rounded-full border border-cs-line bg-cs-raised/85 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-cs-text shadow-sm backdrop-blur sm:top-3" style={{ opacity: box.width - dividerX > 110 ? 1 : 0 }}>
            Vector
          </span>
        </>
      )}

      {p.tool === "inspect" && hover && p.readout && <Loupe s={p.readout} box={box} />}
    </div>
  );
}

function Divider({ x, width, top, height, onPos }: { x: number; width: number; top: number; height: number; onPos: (p: number) => void }) {
  const drag = useRef(false);
  const parent = useRef<HTMLElement | null>(null);
  const set = (clientX: number) => {
    const r = parent.current?.getBoundingClientRect();
    if (r) onPos(clamp((clientX - r.left) / r.width, 0, 1));
  };
  return (
    <div className="pointer-events-none absolute z-10" style={{ left: x, width: 0, top, height }}>
      <div className="absolute inset-y-0 -left-px w-0.5 bg-white/90 shadow-[0_0_12px_rgb(0_0_0/0.45)]" />
      <button
        type="button"
        role="slider"
        aria-label="Compare original and vector"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((x / Math.max(1, width)) * 100)}
        className="pointer-events-auto absolute top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-full border border-white/80 text-[#14161a] shadow-[0_8px_22px_rgb(74_56_24/0.4)] transition-transform hover:scale-105 active:scale-95"
        style={{ background: "var(--cs-iris)" }}
        onPointerDown={(e) => {
          e.stopPropagation();
          parent.current = (e.currentTarget.parentElement?.parentElement as HTMLElement) ?? null;
          drag.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => drag.current && set(e.clientX)}
        onPointerUp={() => (drag.current = false)}
        onPointerCancel={() => (drag.current = false)}
        onKeyDown={(e) => {
          const cur = x / Math.max(1, width);
          if (e.key === "ArrowLeft") onPos(clamp(cur - 0.02, 0, 1));
          else if (e.key === "ArrowRight") onPos(clamp(cur + 0.02, 0, 1));
          else if (e.key === "Home") onPos(0);
          else if (e.key === "End") onPos(1);
          else return;
          e.preventDefault();
        }}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7 5 3 10l4 5M13 5l4 5-4 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

function hex(c: [number, number, number, number] | null) {
  return c && c[3] > 8 ? rgbToHex(c[0], c[1], c[2]) : null;
}

function Loupe({ s, box }: { s: Sample; box: Box }) {
  const o = hex(s.orig);
  const v = hex(s.vec);
  const flip = s.cx > box.width - 190;
  return (
    <div className="cs-glass pointer-events-none absolute z-30 w-44 rounded-xl p-2.5 text-[11.5px]" style={{ left: flip ? s.cx - 188 : s.cx + 16, top: Math.min(s.cy + 16, box.height - 120) }}>
      <p className="cs-num mb-1.5 font-mono text-cs-muted">
        x {s.x} · y {s.y}
      </p>
      <div className="space-y-1">
        <Row label="Original" color={o} />
        <Row label="Vector" color={v} />
      </div>
      {s.de !== null && (
        <p className="cs-num mt-1.5 border-t border-cs-line pt-1.5 text-cs-muted">
          Difference <span className={cx("font-semibold", s.de < 3 ? "text-cs-ok" : s.de < 8 ? "text-cs-gold" : "text-cs-err")}>ΔE {s.de.toFixed(1)}</span>
        </p>
      )}
    </div>
  );
}

function Row({ label, color }: { label: string; color: string | null }) {
  return (
    <div className="flex items-center gap-2">
      <span className="size-4 rounded-md ring-1 ring-ink/25" style={color ? { background: color } : undefined} />
      <span className="w-12 text-cs-muted">{label}</span>
      <span className="font-mono">{color ?? "none"}</span>
    </div>
  );
}
