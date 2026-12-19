/**
 * Places the vector artwork on a canvas (an Instagram post, a poster, an A-series sheet…).
 * Pure vector maths — changing the ratio, fit or backdrop never re-runs the engine.
 */
export type RatioId = "original" | "1:1" | "4:5" | "3:4" | "2:3" | "a" | "9:16" | "16:9" | "1.91:1";
/** crop = fill the canvas and trim the overflow · fit = keep the whole picture, with a margin */
export type FitMode = "crop" | "fit";

export interface RatioInfo {
  id: RatioId;
  label: string;
  hint: string;
  /** 1× canvas size in px. Missing = follows the picture. */
  size?: [number, number];
}

export const RATIOS: RatioInfo[] = [
  { id: "original", label: "Original", hint: "Same shape as the picture" },
  { id: "1:1", label: "1:1", hint: "Square post", size: [1080, 1080] },
  { id: "4:5", label: "4:5", hint: "Portrait post", size: [1080, 1350] },
  { id: "3:4", label: "3:4", hint: "Portrait", size: [1080, 1440] },
  { id: "2:3", label: "2:3", hint: "Poster 40×60 cm", size: [1080, 1620] },
  { id: "a", label: "A-series", hint: "A4, A3, A2… (1 : 1.414)", size: [985, 1393] }, // 1393 / 985 = 1.4142132…, the A-series ratio √2 to within 3 parts in 10 million
  { id: "9:16", label: "9:16", hint: "Story or Reel", size: [1080, 1920] },
  { id: "16:9", label: "16:9", hint: "Widescreen", size: [1920, 1080] },
  { id: "1.91:1", label: "1.91:1", hint: "Landscape link card", size: [1080, 566] },
];

export const FIT_MODES: { id: FitMode; label: string; hint: string }[] = [
  { id: "crop", label: "Fill", hint: "Fills the canvas; the edges of the picture may be trimmed." },
  { id: "fit", label: "Fit", hint: "Keeps the whole picture, with a margin around it." },
];

export interface FrameOptions {
  ratio: RatioId;
  fit: FitMode;
  /** 0–30 % of the shorter canvas side, used by "fit". */
  padding: number;
  /** Backdrop colour behind the artwork, or null for a transparent canvas. */
  background: string | null;
}

export const DEFAULT_FRAME: FrameOptions = { ratio: "original", fit: "fit", padding: 0, background: null };

export interface FrameGeometry {
  /** Canvas size in px (1× export size). */
  W: number;
  H: number;
  /** Artwork scale + offset inside the canvas. */
  s: number;
  tx: number;
  ty: number;
}

export function computeFrame(artW: number, artH: number, o: FrameOptions): FrameGeometry {
  const preset = RATIOS.find((r) => r.id === o.ratio);
  let W: number;
  let H: number;
  if (!preset?.size) {
    // Original: keep the picture's shape, 1080 on the long side.
    const k = 1080 / Math.max(artW, artH);
    W = Math.max(1, Math.round(artW * k));
    H = Math.max(1, Math.round(artH * k));
  } else {
    [W, H] = preset.size;
  }

  let s: number;
  if (o.fit === "crop") {
    s = Math.max(W / artW, H / artH);
  } else {
    const pad = (Math.min(W, H) * Math.min(30, Math.max(0, o.padding))) / 100;
    s = Math.min((W - 2 * pad) / artW, (H - 2 * pad) / artH);
  }
  return { W, H, s, tx: (W - artW * s) / 2, ty: (H - artH * s) / 2 };
}

const r = (n: number) => Math.round(n * 1000) / 1000;

/**
 * The final, self-contained SVG document. When `physical` is given the document also carries its
 * real-world size (width/height in millimetres) so design and print apps open it at that size; the
 * viewBox — and therefore the drawing — is unchanged.
 */
export function buildFramedSvg(inner: string, g: FrameGeometry, o: FrameOptions, physical?: { widthMm: number; heightMm: number }): string {
  const bg = o.background ? `<rect width="${g.W}" height="${g.H}" fill="${o.background}"/>` : "";
  const size = physical ? `width="${r(physical.widthMm)}mm" height="${r(physical.heightMm)}mm"` : `width="${g.W}" height="${g.H}"`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${g.W} ${g.H}">` +
    `<defs><clipPath id="frame"><rect width="${g.W}" height="${g.H}"/></clipPath></defs>` +
    bg +
    `<g clip-path="url(#frame)"><g transform="translate(${r(g.tx)} ${r(g.ty)}) scale(${r(g.s)})">` +
    inner +
    `</g></g></svg>`
  );
}
