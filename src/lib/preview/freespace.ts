/**
 * Finding room for a poster on a photo of a wall, with plain image maths.
 *
 * No machine-learning model is used: walls are the large, smooth areas of a room
 * photo, so we look for regions with almost no edges, clean them up, and then
 * search them for the biggest rectangle of the poster's proportions. It is fast,
 * runs entirely in the browser, ships no model weights (and so no licence
 * restrictions), and the customer can always correct the result by hand.
 *
 * Everything here works on small "analysis" images (≈400 px), never the full photo.
 */

import type { Point, Rect } from "./geometry";

export interface Mask {
  width: number;
  height: number;
  /** 1 = usable (flat) pixel, 0 = busy or blocked. Row-major. */
  data: Uint8Array;
}

export const newMask = (width: number, height: number, fill = 0): Mask => ({ width, height, data: new Uint8Array(width * height).fill(fill) });

/** Rec. 601 luma, 0–255. */
export function luminance(rgba: ArrayLike<number>, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
  return out;
}

/** Separable box blur with clamped edges (running sums, O(n)). */
export function boxBlur(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  if (radius < 1) return src.slice();
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const span = radius * 2 + 1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += src[row + Math.min(width - 1, Math.max(0, i))];
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / span;
      sum += src[row + Math.min(width - 1, x + radius + 1)] - src[row + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += tmp[Math.min(height - 1, Math.max(0, i)) * width + x];
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / span;
      sum += tmp[Math.min(height - 1, y + radius + 1) * width + x] - tmp[Math.max(0, y - radius) * width + x];
    }
  }
  return out;
}

/** Sobel gradient strength in grey levels per pixel. */
export function sobelMagnitude(gray: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(gray.length);
  const at = (x: number, y: number) => gray[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      out[y * width + x] = Math.hypot(gx, gy) / 8;
    }
  }
  return out;
}

export function percentile(values: ArrayLike<number>, p: number): number {
  if (values.length === 0) return 0;
  const sorted = Float32Array.from(values as ArrayLike<number>).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];
}

// ---------------------------------------------------------------------------
// Integral images, morphology, components
// ---------------------------------------------------------------------------

/** Summed-area table, (w+1)×(h+1). */
export function integral(mask: Mask): Uint32Array {
  const { width: w, height: h, data } = mask;
  const ii = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x];
      ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1] + row;
    }
  }
  return ii;
}

export function rectSum(ii: Uint32Array, width: number, x: number, y: number, rw: number, rh: number): number {
  const s = width + 1;
  return ii[(y + rh) * s + x + rw] - ii[y * s + x + rw] - ii[(y + rh) * s + x] + ii[y * s + x];
}

/** Keeps a pixel only if the whole (2r+1)² square around it is set. */
export function erode(mask: Mask, radius: number): Mask {
  if (radius < 1) return { ...mask, data: mask.data.slice() };
  const { width: w, height: h } = mask;
  const ii = integral(mask);
  const out = newMask(w, h);
  const side = radius * 2 + 1;
  for (let y = radius; y < h - radius; y++) {
    for (let x = radius; x < w - radius; x++) {
      if (rectSum(ii, w, x - radius, y - radius, side, side) === side * side) out.data[y * w + x] = 1;
    }
  }
  return out;
}

/** Sets a pixel if anything in the (2r+1)² square around it is set. */
export function dilate(mask: Mask, radius: number): Mask {
  if (radius < 1) return { ...mask, data: mask.data.slice() };
  const { width: w, height: h } = mask;
  const ii = integral(mask);
  const out = newMask(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const y0 = Math.max(0, y - radius);
      const x1 = Math.min(w, x + radius + 1);
      const y1 = Math.min(h, y + radius + 1);
      if (rectSum(ii, w, x0, y0, x1 - x0, y1 - y0) > 0) out.data[y * w + x] = 1;
    }
  }
  return out;
}

/** Removes 4-connected blobs smaller than `minArea` pixels. */
export function removeSmallComponents(mask: Mask, minArea: number): Mask {
  const { width: w, height: h, data } = mask;
  const out = newMask(w, h);
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  for (let start = 0; start < data.length; start++) {
    if (!data[start] || seen[start]) continue;
    let top = 0;
    let count = 0;
    stack[top++] = start;
    seen[start] = 1;
    const members: number[] = [];
    const visit = (j: number) => {
      if (data[j] && !seen[j]) {
        seen[j] = 1;
        stack[top++] = j;
      }
    };
    while (top > 0) {
      const i = stack[--top];
      members.push(i);
      count++;
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
    }
    if (count >= minArea) for (const i of members) out.data[i] = 1;
  }
  return out;
}

export function maskArea(mask: Mask): number {
  let n = 0;
  for (let i = 0; i < mask.data.length; i++) n += mask.data[i];
  return n;
}

// ---------------------------------------------------------------------------
// Flat-surface detection
// ---------------------------------------------------------------------------

export interface FlatOptions {
  /** Edge strength (grey levels / px) below which a pixel counts as smooth. Adaptive when omitted. */
  threshold?: number;
  /** Keep this fraction of the width as a clear border around busy areas (default 1.8%). */
  margin?: number;
  /** Drop smooth blobs smaller than this fraction of the image (default 2%). */
  minAreaFraction?: number;
}

/** Marks the smooth, edge-free parts of the photo — candidate wall space. */
export function detectFlatMask(rgba: ArrayLike<number>, width: number, height: number, options: FlatOptions = {}): Mask {
  const smooth = boxBlur(luminance(rgba, width, height), width, height, Math.max(1, Math.round(width / 170)));
  const gradient = sobelMagnitude(smooth, width, height);
  const threshold = options.threshold ?? Math.min(9, Math.max(2.5, percentile(gradient, 0.7) * 1.1));

  let mask = newMask(width, height);
  for (let i = 0; i < gradient.length; i++) mask.data[i] = gradient[i] < threshold ? 1 : 0;

  mask = dilate(erode(mask, 1), 1); // opening: drop single-pixel noise
  mask = removeSmallComponents(mask, Math.round(width * height * (options.minAreaFraction ?? 0.02)));
  return erode(mask, Math.max(1, Math.round(width * (options.margin ?? 0.018))));
}

/** Magic-wand: grows a region of similar colour out from a point the customer tapped. */
export function regionGrow(rgba: ArrayLike<number>, width: number, height: number, seed: Point, tolerance = 34): Mask {
  const sx = Math.min(width - 1, Math.max(0, Math.round(seed.x)));
  const sy = Math.min(height - 1, Math.max(0, Math.round(seed.y)));
  const channel = (c: number) => boxBlur(Float32Array.from({ length: width * height }, (_, i) => rgba[i * 4 + c]), width, height, 1);
  const r = channel(0);
  const g = channel(1);
  const b = channel(2);

  const out = newMask(width, height);
  const stack: number[] = [sy * width + sx];
  out.data[stack[0]] = 1;
  let n = 1;
  let mr = r[stack[0]];
  let mg = g[stack[0]];
  let mb = b[stack[0]];
  const step = tolerance * 0.3;

  while (stack.length) {
    const i = stack.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
      if (j < 0 || out.data[j]) continue;
      const fromMean = Math.hypot(r[j] - mr, g[j] - mg, b[j] - mb);
      const fromParent = Math.hypot(r[j] - r[i], g[j] - g[i], b[j] - b[i]);
      if (fromMean > tolerance || fromParent > step) continue;
      out.data[j] = 1;
      stack.push(j);
      n++;
      mr += (r[j] - mr) / n;
      mg += (g[j] - mg) / n;
      mb += (b[j] - mb) / n;
    }
  }
  const opened = dilate(erode(out, 1), 1);
  return opened.data[sy * width + sx] ? opened : out;
}

// ---------------------------------------------------------------------------
// Searching a mask for the best place to hang something
// ---------------------------------------------------------------------------

export interface FreeRectOptions {
  /** Use this fraction (0–1) of the biggest rectangle that fits. Default 1. */
  fraction?: number;
  /** Where the rectangle's centre should end up, if possible. Default: upper-middle of the free area. */
  prefer?: Point;
  /** Smallest acceptable height in mask pixels. */
  minHeight?: number;
}

/** Centre of the free area, nudged up to roughly eye level (the usual hanging height). */
export function preferredCentre(mask: Mask): Point | null {
  const { width: w, height: h, data } = mask;
  let sx = 0;
  let n = 0;
  let top = h;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!data[y * w + x]) continue;
      sx += x;
      n++;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (n === 0) return null;
  return { x: sx / n, y: top + (bottom - top) * 0.42 };
}

/** The biggest free rectangle with the given width ÷ height ratio, placed near the preferred spot. */
export function largestFreeRect(mask: Mask, aspect: number, options: FreeRectOptions = {}): Rect | null {
  const { width: w, height: h } = mask;
  if (!(aspect > 0) || !Number.isFinite(aspect)) return null;
  const ii = integral(mask);
  const widthFor = (rh: number) => Math.max(1, Math.round(rh * aspect));
  const isFree = (x: number, y: number, rw: number, rh: number) => rectSum(ii, w, x, y, rw, rh) === rw * rh;

  const exists = (rh: number) => {
    const rw = widthFor(rh);
    if (rw > w || rh > h) return false;
    for (let y = 0; y + rh <= h; y++) for (let x = 0; x + rw <= w; x++) if (isFree(x, y, rw, rh)) return true;
    return false;
  };

  const minHeight = options.minHeight ?? 3;
  let lo = minHeight;
  let hi = Math.min(h, Math.floor(w / aspect));
  if (hi < lo || !exists(lo)) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (exists(mid)) lo = mid;
    else hi = mid - 1;
  }

  const rh = Math.max(minHeight, Math.round(lo * (options.fraction ?? 1)));
  const rw = widthFor(rh);
  const prefer = options.prefer ?? preferredCentre(mask) ?? { x: w / 2, y: h / 2 };

  let best: Rect | null = null;
  let bestDistance = Infinity;
  for (let y = 0; y + rh <= h; y++) {
    for (let x = 0; x + rw <= w; x++) {
      if (!isFree(x, y, rw, rh)) continue;
      const d = Math.hypot(x + rw / 2 - prefer.x, y + rh / 2 - prefer.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = { x, y, width: rw, height: rh };
      }
    }
  }
  return best;
}

/** A copy of the mask with `rect` (grown by `pad`) blocked, so the next item finds another spot. */
export function occupy(mask: Mask, rect: Rect, pad = 0): Mask {
  const out: Mask = { ...mask, data: mask.data.slice() };
  const x0 = Math.max(0, Math.floor(rect.x - pad));
  const y0 = Math.max(0, Math.floor(rect.y - pad));
  const x1 = Math.min(mask.width, Math.ceil(rect.x + rect.width + pad));
  const y1 = Math.min(mask.height, Math.ceil(rect.y + rect.height + pad));
  for (let y = y0; y < y1; y++) out.data.fill(0, y * mask.width + x0, y * mask.width + x1);
  return out;
}
