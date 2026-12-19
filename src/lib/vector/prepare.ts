/**
 * Stage 1 — preparing the working image.
 *
 * Takes the decoded picture and produces the raster the rest of the pipeline works on:
 *   - flattens transparency when the user asked for an opaque result,
 *   - recovers the original pixels of nearest-neighbour enlargements ("pixel art"),
 *   - evens out uneven lighting (scans, photos of paper),
 *   - reduces noise with an edge-preserving filter,
 *   - resamples to a working size chosen from the detail level, never destroying the original.
 *
 * Small pictures are enlarged with a smooth filter before colours are separated. That is what makes
 * boundaries accurate to a fraction of a source pixel: thresholding an interpolated picture places the
 * edge where the original anti-aliasing says it is, rather than snapping it to the pixel grid.
 */
import { deblock, detectBlocks, resampleRaster, type Raster } from "./resample";
import type { Analysis, BaseImage, DetailLevel, VectorSettings } from "./types";

export interface Prepared extends Raster {
  /** native = work × ax + bx (and likewise for y). */
  toNative: { ax: number; bx: number; ay: number; by: number };
  /** Working pixels per effective source pixel (≥ 1): how big one "stair step" of the source is. */
  stairScale: number;
  nativeWidth: number;
  nativeHeight: number;
  /** True if exact enlarged pixels were detected and removed. */
  deblocked: boolean;
}

const PIXEL_BUDGET: Record<DetailLevel, number> = { low: 0.7e6, medium: 1.5e6, high: 2.6e6 };
/** Largest enlargement factor of small pictures per detail level. Beyond this there is nothing more to gain. */
const MAX_ENLARGE: Record<DetailLevel, number> = { low: 3, medium: 4, high: 6 };

export function workingSizeFor(effW: number, effH: number, detail: DetailLevel, maxEnlarge = MAX_ENLARGE[detail]) {
  const budget = PIXEL_BUDGET[detail];
  const s = Math.min(maxEnlarge, Math.sqrt(budget / (effW * effH)));
  return { s, width: Math.max(1, Math.round(effW * s)), height: Math.max(1, Math.round(effH * s)) };
}

/** Composites over white so the result is fully opaque. */
export function flattenOnWhite(img: Raster): Raster {
  const out = new Uint8ClampedArray(img.data.length);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    out[i] = d[i] * a + 255 * (1 - a);
    out[i + 1] = d[i + 1] * a + 255 * (1 - a);
    out[i + 2] = d[i + 2] * a + 255 * (1 - a);
    out[i + 3] = 255;
  }
  return { width: img.width, height: img.height, data: out };
}

/**
 * Edge-preserving smoothing (bilateral filter): averages only with neighbours of similar colour, so
 * JPEG blocks and grain disappear but edges stay sharp. Transparent pixels are left alone.
 */
export function bilateralDenoise(img: Raster, strength: number): Raster {
  if (strength <= 0) return img;
  const t = strength / 100;
  const radius = strength >= 35 ? 2 : 1;
  const sigmaRange = 4 + 34 * Math.pow(t, 0.8);
  const sigmaSpatial = radius === 1 ? 0.9 : 1.5;
  const { width: w, height: h, data } = img;
  const out = new Uint8ClampedArray(data);

  const rangeLut = new Float32Array(256);
  for (let d = 0; d < 256; d++) rangeLut[d] = Math.exp(-(d * d) / (2 * sigmaRange * sigmaRange));
  const side = radius * 2 + 1;
  const spatial = new Float32Array(side * side);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      spatial[(dy + radius) * side + dx + radius] = Math.exp(-(dx * dx + dy * dy) / (2 * sigmaSpatial * sigmaSpatial));
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (data[p + 3] < 128) continue;
      const r0 = data[p];
      const g0 = data[p + 1];
      const b0 = data[p + 2];
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sw = 0;
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(h - 1, y + radius);
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const q = (yy * w + xx) * 4;
          if (data[q + 3] < 128) continue;
          const dr = data[q] - r0;
          const dg = data[q + 1] - g0;
          const db = data[q + 2] - b0;
          const d = ((dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db)) / 3;
          const wgt = spatial[(yy - y + radius) * side + (xx - x + radius)] * rangeLut[d | 0];
          sr += wgt * data[q];
          sg += wgt * data[q + 1];
          sb += wgt * data[q + 2];
          sw += wgt;
        }
      }
      out[p] = sr / sw;
      out[p + 1] = sg / sw;
      out[p + 2] = sb / sw;
    }
  }
  return { width: w, height: h, data: out };
}

/**
 * Levels uneven lighting: estimates how bright the "paper" is in each part of the picture
 * (a high percentile per cell, so thin ink lines don't count) and divides it out.
 */
export function evenLighting(img: Raster): Raster {
  const { width: w, height: h, data } = img;
  const cell = Math.max(16, Math.round(Math.max(w, h) / 36));
  const gw = Math.ceil(w / cell);
  const gh = Math.ceil(h / cell);
  const grid = new Float32Array(gw * gh);
  const luma = (p: number) => (data[p] * 54 + data[p + 1] * 183 + data[p + 2] * 19) >> 8;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const hist = new Uint32Array(256);
      let c = 0;
      for (let y = gy * cell; y < Math.min(h, (gy + 1) * cell); y++) {
        for (let x = gx * cell; x < Math.min(w, (gx + 1) * cell); x++) {
          const p = (y * w + x) * 4;
          if (data[p + 3] < 128) continue;
          hist[luma(p)]++;
          c++;
        }
      }
      if (c === 0) {
        grid[gy * gw + gx] = -1;
        continue;
      }
      let acc = 0;
      let v = 255;
      for (let l = 0; l < 256; l++) {
        acc += hist[l];
        if (acc >= c * 0.9) {
          v = l;
          break;
        }
      }
      grid[gy * gw + gx] = v;
    }
  }
  // Reject cells dominated by ink: take the median of each 3×3 neighbourhood, then smooth a little.
  const med = new Float32Array(gw * gh);
  const tmp: number[] = [];
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      tmp.length = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = gx + dx;
          const y = gy + dy;
          if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const v = grid[y * gw + x];
          if (v >= 0) tmp.push(v);
        }
      }
      tmp.sort((a, b) => a - b);
      med[gy * gw + gx] = tmp.length ? tmp[tmp.length >> 1] : 255;
    }
  }
  let paper = 0;
  for (let i = 0; i < med.length; i++) paper = Math.max(paper, med[i]);
  const out = new Uint8ClampedArray(data);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(gh - 1, Math.max(0, y / cell - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(gh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(gw - 1, Math.max(0, x / cell - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(gw - 1, x0 + 1);
      const tx = fx - x0;
      const bg =
        med[y0 * gw + x0] * (1 - tx) * (1 - ty) +
        med[y0 * gw + x1] * tx * (1 - ty) +
        med[y1 * gw + x0] * (1 - tx) * ty +
        med[y1 * gw + x1] * tx * ty;
      const gain = Math.min(2.5, Math.max(0.8, paper / Math.max(40, bg)));
      const p = (y * w + x) * 4;
      out[p] = data[p] * gain;
      out[p + 1] = data[p + 1] * gain;
      out[p + 2] = data[p + 2] * gain;
    }
  }
  return { width: w, height: h, data: out };
}

export function prepareImage(base: BaseImage, settings: VectorSettings, analysis: Analysis | null): Prepared {
  let cur: Raster = base;
  let ax = base.nativeWidth / base.width;
  let ay = base.nativeHeight / base.height;
  let bx = 0;
  let by = 0;
  let deblocked = false;

  if (!settings.transparency) cur = flattenOnWhite(cur);

  // Enlarged pixel grids are reduced back to their true pixels first.
  if (base.nativeWidth === base.width && base.nativeHeight === base.height && (analysis?.blockSize ?? 1) > 1) {
    const info = detectBlocks(base);
    if (info) {
      const k = info.size;
      const shiftX = (k - info.phaseX) % k;
      const shiftY = (k - info.phaseY) % k;
      cur = deblock(cur, info);
      ax = k;
      ay = k;
      bx = -shiftX;
      by = -shiftY;
      deblocked = true;
    }
  }

  if (settings.evenLighting) cur = evenLighting(cur);

  const effW = cur.width;
  const effH = cur.height;
  const { s, width, height } = workingSizeFor(effW, effH, settings.detail);

  // Denoise where it is cheapest: before enlarging, after shrinking.
  if (s >= 1) {
    cur = bilateralDenoise(cur, settings.denoise);
    if (width !== effW || height !== effH) cur = resampleRaster(cur, width, height);
  } else {
    cur = resampleRaster(cur, width, height);
    cur = bilateralDenoise(cur, settings.denoise);
  }

  // Map working pixel coordinates back to native pixels: effective px → native px is (k·i − shift).
  const wx = effW / width;
  const wy = effH / height;
  return {
    width: cur.width,
    height: cur.height,
    data: cur.data,
    toNative: { ax: wx * ax, bx, ay: wy * ay, by },
    stairScale: Math.max(1, s),
    nativeWidth: base.nativeWidth,
    nativeHeight: base.nativeHeight,
    deblocked,
  };
}
