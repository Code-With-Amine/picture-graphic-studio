/**
 * Places the traced artwork on an Instagram-sized canvas. Pure vector math —
 * changing ratio / fit never re-traces the image.
 */
export type RatioId = "original" | "1:1" | "4:5" | "9:16" | "1.91:1";
export type FitMode = "crop" | "fit-transparent" | "fit-color";

export const RATIOS: { id: RatioId; label: string; hint: string; size?: [number, number] }[] = [
  { id: "original", label: "Original", hint: "Source shape" },
  { id: "1:1", label: "1:1", hint: "Square post", size: [1080, 1080] },
  { id: "4:5", label: "4:5", hint: "Portrait post", size: [1080, 1350] },
  { id: "9:16", label: "9:16", hint: "Story / Reel", size: [1080, 1920] },
  { id: "1.91:1", label: "1.91:1", hint: "Landscape", size: [1080, 566] },
];

export const FIT_MODES: { id: FitMode; label: string }[] = [
  { id: "crop", label: "Crop to fill" },
  { id: "fit-transparent", label: "Fit · clear" },
  { id: "fit-color", label: "Fit · color" },
];

export interface FrameOptions {
  ratio: RatioId;
  fit: FitMode;
  /** 0–30 % of the shorter canvas side, used by the fit modes. */
  padding: number;
  background: string;
}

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
  let W: number, H: number;
  if (!preset?.size) {
    // Original: keep source shape, 1080 on the long side.
    const k = 1080 / Math.max(artW, artH);
    W = Math.round(artW * k);
    H = Math.round(artH * k);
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

/** Final, self-contained SVG document. */
export function buildFramedSvg(inner: string, g: FrameGeometry, o: FrameOptions): string {
  const bg = o.fit === "fit-color" ? `<rect width="${g.W}" height="${g.H}" fill="${o.background}"/>` : "";
  const clipId = "frame";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${g.W}" height="${g.H}" viewBox="0 0 ${g.W} ${g.H}">` +
    `<defs><clipPath id="${clipId}"><rect width="${g.W}" height="${g.H}"/></clipPath></defs>` +
    bg +
    `<g clip-path="url(#${clipId})"><g transform="translate(${r(g.tx)} ${r(g.ty)}) scale(${r(g.s)})">` +
    inner +
    `</g></g></svg>`
  );
}
