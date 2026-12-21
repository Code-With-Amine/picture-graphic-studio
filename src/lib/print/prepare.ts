/**
 * Sticker preparation, end to end and deterministic: from the decoded picture and the administrator's
 * decisions to the production raster plus the outlines (artwork, border, cut path, bleed). The
 * wizard calls this to preview and to approve; an order calls it again to rebuild exactly what was
 * approved.
 */
import { analyzeAlpha, cropRaster, type AlphaAnalysis } from "./alpha";
import { sha256Hex } from "./deflate";
import { buildStickerOutlines, type StickerOutlines } from "./sticker";
import type { Raster, StickerConfig, StickerSource } from "./types";

/** Bumped whenever the outline algorithm changes in a way that moves a cut path. Stored with every approval. */
export const OUTLINE_ALGORITHM = 1;

export interface StickerPrepInput {
  source: StickerSource;
  /** transparent: the decoded original · background-removed: the cut-out · whole-image: the decoded original. */
  raster: Raster;
  /** Width of the finished artwork box in mm; the height follows from the picture's proportions. */
  widthMm: number;
  config: StickerConfig;
  /** Crop empty canvas around the subject (cut-outs only). Default true. */
  trimEmpty?: boolean;
  /** How far beyond the cut path the nesting keep-out zone reaches. */
  keepoutMm: number;
  /** Rounded corners (mm) for whole-image stickers. */
  cornerMm?: number;
  mmPerPx?: number;
}

export interface StickerPrepResult {
  /** Production raster: cleaned, cropped, straight alpha. */
  artwork: Raster;
  widthMm: number;
  heightMm: number;
  outlines: StickerOutlines;
  alpha: AlphaAnalysis;
  notes: string[];
}

/** Makes every pixel opaque (compositing any translucency over white) and rounds the corners. */
export function makeWholeImage(src: Raster, widthMm: number, cornerMm: number): Raster {
  const { width: w, height: h } = src;
  const out = new Uint8ClampedArray(src.data);
  for (let i = 0; i < w * h; i++) {
    const a = out[i * 4 + 3] / 255;
    if (a < 1) for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(out[i * 4 + c] * a + 255 * (1 - a));
    out[i * 4 + 3] = 255;
  }
  if (cornerMm > 0) {
    const r = Math.min((cornerMm / widthMm) * w, Math.min(w, h) / 2);
    for (let y = 0; y < Math.ceil(r); y++) {
      for (let x = 0; x < Math.ceil(r); x++) {
        // distance of the pixel centre from the corner arc's centre, with a 1 px anti-aliased edge
        const d = Math.hypot(r - (x + 0.5), r - (y + 0.5));
        const cover = Math.max(0, Math.min(1, r - d + 0.5));
        if (cover >= 1) continue;
        const a = Math.round(cover * 255);
        for (const [px, py] of [[x, y], [w - 1 - x, y], [x, h - 1 - y], [w - 1 - x, h - 1 - y]]) out[(py * w + px) * 4 + 3] = a;
      }
    }
  }
  return { width: w, height: h, data: out };
}

/** Drops pixels that are invisible but would still pull the outline (alpha < 16). */
function clearInvisible(src: Raster): Raster {
  const out = new Uint8ClampedArray(src.data);
  for (let i = 0; i < src.width * src.height; i++) if (out[i * 4 + 3] < 16) out[i * 4 + 3] = 0;
  return { width: src.width, height: src.height, data: out };
}

export function prepareSticker(input: StickerPrepInput): StickerPrepResult {
  const notes: string[] = [];
  let art: Raster;
  if (input.source === "whole-image") {
    art = makeWholeImage(input.raster, input.widthMm, input.cornerMm ?? 0);
  } else {
    art = clearInvisible(input.raster);
    const first = analyzeAlpha(art, input.config.alphaThreshold);
    if (first.verdict === "empty") throw new Error("There is no artwork left after preparation: every pixel is transparent.");
    if ((input.trimEmpty ?? true) && first.subjectBox) {
      const b = first.subjectBox;
      const pad = Math.max(1, Math.round(Math.max(b.w, b.h) * 0.005));
      const x0 = Math.max(0, b.x - pad);
      const y0 = Math.max(0, b.y - pad);
      const box = { x: x0, y: y0, w: Math.min(art.width, b.x + b.w + pad) - x0, h: Math.min(art.height, b.y + b.h + pad) - y0 };
      if (box.w < art.width || box.h < art.height) {
        art = cropRaster(art, box);
        notes.push(`Empty canvas around the artwork was trimmed (${input.raster.width} × ${input.raster.height} → ${art.width} × ${art.height} px).`);
      }
    }
  }
  const widthMm = input.widthMm;
  const heightMm = (input.widthMm * art.height) / art.width;
  const outlines = buildStickerOutlines(art, widthMm, heightMm, input.config, { keepoutMm: input.keepoutMm, mmPerPx: input.mmPerPx });
  if (outlines.stats.holesFilled > 0) notes.push(`${outlines.stats.holesFilled} enclosed hole(s) were closed so the cutter makes one clean outer cut.`);
  if (outlines.stats.pieces > 1) notes.push(`The artwork has ${outlines.stats.pieces} separate pieces: each gets its own cut path and they stay together on the sheet.`);
  return { artwork: art, widthMm, heightMm, outlines, alpha: analyzeAlpha(art, input.config.alphaThreshold), notes };
}

/** A short fingerprint of the cut path: stored at approval and compared when an order rebuilds the outlines. */
export async function outlineFingerprint(o: Pick<StickerOutlines, "cutlineFlat" | "widthMm" | "heightMm">): Promise<string> {
  const q = (n: number) => Math.round(n * 100) / 100;
  const text = JSON.stringify({ a: OUTLINE_ALGORITHM, w: q(o.widthMm), h: q(o.heightMm), c: o.cutlineFlat.map((p) => p.map((pt) => [q(pt.x), q(pt.y)])) });
  return (await sha256Hex(new TextEncoder().encode(text))).slice(0, 32);
}
