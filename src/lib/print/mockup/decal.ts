/**
 * Builds the picture of the PRINTED product that the mockups put into their scenes: a die-cut sticker
 * (artwork + border, clipped to the cut path) or a poster (artwork + approved or mockup-only frame, trimmed).
 * Browser only (canvas). The result is presentation only: it never goes into a production file.
 */
import { computePosterLayout, frameColorHex } from "../poster";
import type { StickerOutlines } from "../sticker";
import type { PosterConfig, Raster } from "../types";

export interface Decal {
  canvas: HTMLCanvasElement;
  /** The size the picture has in real life (mm). */
  widthMm: number;
  heightMm: number;
}

export function rasterToCanvas(raster: Raster): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = raster.width;
  canvas.height = raster.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
  return canvas;
}

export function stickerDecal(o: { artwork: Raster; outlines: StickerOutlines; borderColor: string; pxPerMm?: number }): Decal {
  const { bounds } = o.outlines;
  const widthMm = bounds.maxX - bounds.minX;
  const heightMm = bounds.maxY - bounds.minY;
  const k = o.pxPerMm ?? Math.min(10, 2400 / Math.max(widthMm, heightMm));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.ceil(widthMm * k));
  canvas.height = Math.max(2, Math.ceil(heightMm * k));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(-bounds.minX * k, -bounds.minY * k);
  ctx.scale(k, k);
  // everything inside the cut path is sticker: border colour first, the artwork on top
  ctx.beginPath();
  for (const poly of o.outlines.cutlineFlat) {
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
  }
  ctx.clip("nonzero");
  ctx.fillStyle = o.borderColor;
  ctx.fillRect(bounds.minX - 1, bounds.minY - 1, widthMm + 2, heightMm + 2);
  ctx.drawImage(rasterToCanvas(o.artwork), 0, 0, o.outlines.widthMm, o.outlines.heightMm);
  return { canvas, widthMm, heightMm };
}

export function posterDecal(o: { art: Raster | HTMLCanvasElement; config: PosterConfig; trimWidthMm: number; trimHeightMm: number; pxPerMm?: number }): Decal {
  const source = "getContext" in o.art ? o.art : rasterToCanvas(o.art);
  const aspect = source.width / source.height;
  // The mockup shows the frame the administrator configured, whether or not it is approved for print;
  // with no frame configured there is none.
  const config: PosterConfig = { ...o.config, bleedMm: 0, frame: { ...o.config.frame, printed: o.config.frame.enabled } };
  const layout = computePosterLayout(aspect, o.trimWidthMm, o.trimHeightMm, config);
  const k = o.pxPerMm ?? Math.min(8, 2200 / Math.max(o.trimWidthMm, o.trimHeightMm));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(2, Math.round(o.trimWidthMm * k));
  canvas.height = Math.max(2, Math.round(o.trimHeightMm * k));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.scale(k, k);
  ctx.fillStyle = layout.framePrinted ? frameColorHex(config.frame) : "#ffffff";
  ctx.fillRect(0, 0, o.trimWidthMm, o.trimHeightMm);
  if (layout.clip) {
    ctx.beginPath();
    ctx.rect(layout.clip.x - layout.trim.x, layout.clip.y - layout.trim.y, layout.clip.w, layout.clip.h);
    ctx.clip();
  }
  ctx.drawImage(source, layout.art.x - layout.trim.x, layout.art.y - layout.trim.y, layout.art.w, layout.art.h);
  return { canvas, widthMm: o.trimWidthMm, heightMm: o.trimHeightMm };
}
