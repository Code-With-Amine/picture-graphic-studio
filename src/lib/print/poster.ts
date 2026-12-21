/**
 * Poster composition: where the artwork sits on the page and what is printed around it.
 *
 * The page is the TRIM size of the chosen variant plus the bleed on every side. A frame (border) is
 * part of the print only when the administrator has explicitly approved it for print; otherwise it is
 * a mockup-only decoration and the print file is the bare artwork.
 */
import { FRAME_COLORS, type PosterConfig } from "./types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PosterLayout {
  /** Page = trim + bleed on every side. */
  pageW: number;
  pageH: number;
  bleedMm: number;
  /** The finished (trimmed) poster, inside the page. */
  trim: Rect;
  /** Area available to the artwork (the trim, less a printed frame). */
  inner: Rect;
  /** Where the artwork picture is drawn. May be larger than `inner` for "cover" (then clipped). */
  art: Rect;
  clip: Rect | null;
  /** Printed frame thickness in mm (0 = none). */
  frameMm: number;
  /** Colour filling the page behind the artwork (frame colour, or white). */
  background: string;
  /** The frame is a printed element. */
  framePrinted: boolean;
  warnings: string[];
}

export function frameColorHex(frame: PosterConfig["frame"]): string {
  return frame.colorId === "custom" ? frame.color : FRAME_COLORS[frame.colorId].hex;
}

/** Frame thickness for one size, in mm, limited so the artwork keeps at least 20 % of each side. */
export function frameThicknessMm(frame: PosterConfig["frame"], trimW: number, trimH: number): number {
  const base = frame.thicknessMode === "percent" ? (frame.thickness / 100) * Math.min(trimW, trimH) : frame.thickness;
  return Math.max(0, Math.min(base, 0.4 * Math.min(trimW, trimH)));
}

export function computePosterLayout(artAspect: number, trimW: number, trimH: number, cfg: PosterConfig): PosterLayout {
  if (!(artAspect > 0) || !(trimW > 0) || !(trimH > 0)) throw new Error("A poster needs a positive artwork shape and print size.");
  const bleed = Math.max(0, cfg.bleedMm);
  const pageW = trimW + 2 * bleed;
  const pageH = trimH + 2 * bleed;
  const trim: Rect = { x: bleed, y: bleed, w: trimW, h: trimH };
  const printedFrame = cfg.frame.enabled && cfg.frame.printed;
  const t = printedFrame ? frameThicknessMm(cfg.frame, trimW, trimH) : 0;
  const inner: Rect = { x: trim.x + t, y: trim.y + t, w: trimW - 2 * t, h: trimH - 2 * t };
  const background = printedFrame ? frameColorHex(cfg.frame) : "#ffffff";
  const warnings: string[] = [];

  const contain = (box: Rect): Rect => {
    const s = Math.min(box.w / artAspect, box.h);
    const h = s;
    const w = s * artAspect;
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  };
  const cover = (box: Rect): Rect => {
    const h = Math.max(box.h, box.w / artAspect);
    const w = h * artAspect;
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  };

  let art: Rect;
  let clip: Rect | null = null;
  if (cfg.frame.fit === "cover") {
    // fill the inner area; without a frame, fill the whole page so the bleed carries artwork too
    const target: Rect = printedFrame ? inner : { x: 0, y: 0, w: pageW, h: pageH };
    art = cover(target);
    clip = target;
    const lost = 1 - Math.min(1, (target.w * target.h) / (art.w * art.h));
    if (lost > 0.01) warnings.push(`Fill mode trims about ${Math.round(lost * 100)}% of the artwork at the edges.`);
  } else {
    art = contain(inner);
    const bands = 1 - (art.w * art.h) / (inner.w * inner.h);
    if (bands > 0.01) warnings.push(`The artwork's proportions differ from this print size: ${printedFrame ? "extra frame colour" : "white bands"} will show beside it (${Math.round(bands * 100)}% of the area).`);
  }
  return { pageW, pageH, bleedMm: bleed, trim, inner, art, clip, frameMm: t, background, framePrinted: printedFrame, warnings };
}
