import { rasterToCanvas } from "@/lib/print/mockup/decal";
import { downscaleRgba } from "@/lib/print/image";
import type { Raster } from "@/lib/print/types";

/** Longest border that is ever removed, as a share of each side (a safety limit, not a target). */
const MAX_TRIM = 0.12;

/**
 * Removes a plain paper margin (white, cream, light grey) that is part of the picture file itself, so the poster
 * sits right up against the frame instead of showing a second, painted-in border. Only rows and columns that are
 * one flat light colour are removed, from the outside in, so no part of the actual artwork is ever cut off.
 * Artwork without such a margin is returned untouched.
 */
export function trimPaperBorder(raster: Raster): Raster {
  const { width: w, height: h, data } = raster;
  const at = (x: number, y: number) => (y * w + x) * 4;

  const flatLine = (ref: [number, number, number], count: number, pixel: (i: number) => number): boolean => {
    let off = 0;
    for (let i = 0; i < count; i++) {
      const p = pixel(i);
      if (data[p + 3] < 250) return false;
      const d = Math.abs(data[p] - ref[0]) + Math.abs(data[p + 1] - ref[1]) + Math.abs(data[p + 2] - ref[2]);
      if (d > 48) off++;
    }
    return off <= count * 0.03;
  };
  const isPaper = (c: [number, number, number]) => Math.min(...c) >= 185 && Math.max(...c) - Math.min(...c) <= 70;
  const median = (vals: number[]) => vals.sort((a, b) => a - b)[vals.length >> 1];
  const edgeColour = (count: number, pixel: (i: number) => number): [number, number, number] => {
    const step = Math.max(1, Math.floor(count / 64));
    const r: number[] = [], g: number[] = [], b: number[] = [];
    for (let i = 0; i < count; i += step) {
      const p = pixel(i);
      r.push(data[p]); g.push(data[p + 1]); b.push(data[p + 2]);
    }
    return [median(r), median(g), median(b)];
  };

  // how many flat paper lines there are on one side
  const measure = (count: number, along: number, line: (n: number) => (i: number) => number, limit: number): number => {
    const first = line(0);
    const ref = edgeColour(along, first);
    if (!isPaper(ref)) return 0;
    let n = 0;
    while (n < limit && flatLine(ref, along, line(n))) n++;
    return n;
  };

  const top = measure(h, w, (n) => (i) => at(i, n), Math.floor(h * MAX_TRIM));
  const bottom = measure(h, w, (n) => (i) => at(i, h - 1 - n), Math.floor(h * MAX_TRIM));
  const left = measure(w, h, (n) => (i) => at(n, i), Math.floor(w * MAX_TRIM));
  const right = measure(w, h, (n) => (i) => at(w - 1 - n, i), Math.floor(w * MAX_TRIM));
  if (top + bottom + left + right === 0) return raster;

  // one more pixel on each trimmed side removes the soft edge where the margin meets the picture
  const x0 = left ? left + 1 : 0, x1 = w - (right ? right + 1 : 0);
  const y0 = top ? top + 1 : 0, y1 = h - (bottom ? bottom + 1 : 0);
  const nw = x1 - x0, nh = y1 - y0;
  if (nw < w * 0.5 || nh < h * 0.5) return raster;
  const out = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y++) out.set(data.subarray(at(x0, y0 + y), at(x0, y0 + y) + nw * 4), y * nw * 4);
  return { width: nw, height: nh, data: out };
}

/** The poster artwork as a canvas for the gallery scenes: whole, at its own proportions (minus any painted-in paper margin), at most `side` px on its longest edge. */
export function posterArtCanvas(source: Raster, side = 3200): HTMLCanvasElement {
  const raster = trimPaperBorder(source);
  const longest = Math.max(raster.width, raster.height);
  const fitted = longest <= side ? raster : downscaleRgba(raster, Math.max(2, Math.round((raster.width * side) / longest)));
  return rasterToCanvas(fitted);
}
