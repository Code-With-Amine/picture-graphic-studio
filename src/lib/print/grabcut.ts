/**
 * "Smart cut-out" for pictures whose backdrop is not a flat colour: OpenCV's GrabCut (colour models of
 * subject and backdrop, refined by a graph cut), run on a reduced copy and scaled back up. OpenCV.js
 * is the library the room-preview studio already ships; nothing is uploaded — it runs on the device.
 *
 * Starts from the rectangle around the subject, or from the flat-backdrop guess, and always obeys the
 * administrator's "keep" / "erase" brush strokes.
 */
import type * as CvModule from "@techstark/opencv-js";
import { downscaleRgba } from "./image";
import { HINT_ERASE, HINT_KEEP } from "./matte";
import type { Raster } from "./types";

export type Cv = typeof CvModule;

export interface GrabCutOptions {
  /** Longest side of the working copy. Larger is more precise and slower. */
  maxSide: number;
  iterations: number;
  hints: Uint8Array | null;
  /** First guess of the backdrop (1 = backdrop) at full size, or null to start from the rectangle. */
  initialBackground: Uint8Array | null;
  /** Rectangle around the subject at full size; default is the picture inset by 3 %. */
  rect: { x: number; y: number; w: number; h: number } | null;
  /** Seed of OpenCV's random generator (its colour models start from random centres): same seed, same cut-out. */
  seed: number;
}

export const DEFAULT_GRABCUT: GrabCutOptions = { maxSide: 640, iterations: 5, hints: null, initialBackground: null, rect: null, seed: 1 };

/**
 * A first guess of the backdrop from the picture's own border: the colours found around the edge
 * (k-means, up to 8 groups, deterministic) describe the backdrop; pixels that match one of them are
 * "probably backdrop", the rest "probably subject". GrabCut starting from that settles on the same
 * answer every time, where starting from "everything inside the rectangle is subject" does not.
 */
export function borderPrior(img: Raster, rimFraction = 0.04, k = 8): Uint8Array {
  const { width: w, height: h, data } = img;
  const rim = Math.max(2, Math.round(Math.min(w, h) * rimFraction));
  const samples: number[] = [];
  const step = Math.max(1, Math.floor((2 * (w + h) * rim) / 6000));
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= rim && x < w - rim && y >= rim && y < h - rim) {
        x = w - rim - 1;
        continue;
      }
      if (n++ % step) continue;
      const i = (y * w + x) * 4;
      samples.push(data[i], data[i + 1], data[i + 2]);
    }
  }
  const m = samples.length / 3;
  if (m < k) return new Uint8Array(w * h);
  // evenly spaced picks in luminance order as starting centres
  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => samples[a * 3] + samples[a * 3 + 1] + samples[a * 3 + 2] - (samples[b * 3] + samples[b * 3 + 1] + samples[b * 3 + 2]));
  const centres = Array.from({ length: k }, (_, c) => {
    const j = order[Math.floor(((c + 0.5) / k) * m)];
    return [samples[j * 3], samples[j * 3 + 1], samples[j * 3 + 2]];
  });
  const owner = new Int32Array(m);
  for (let it = 0; it < 12; it++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < m; i++) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (samples[i * 3] - centres[c][0]) ** 2 + (samples[i * 3 + 1] - centres[c][1]) ** 2 + (samples[i * 3 + 2] - centres[c][2]) ** 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      owner[i] = best;
      sum[best][0] += samples[i * 3];
      sum[best][1] += samples[i * 3 + 1];
      sum[best][2] += samples[i * 3 + 2];
      sum[best][3]++;
    }
    for (let c = 0; c < k; c++) if (sum[c][3]) centres[c] = [sum[c][0] / sum[c][3], sum[c][1] / sum[c][3], sum[c][2] / sum[c][3]];
  }
  // groups that hold under 4 % of the rim are probably the subject poking into it: not backdrop
  const count = new Int32Array(k);
  const dists: number[] = [];
  for (let i = 0; i < m; i++) count[owner[i]]++;
  const live = centres.filter((_, c) => count[c] / m >= 0.04);
  for (let i = 0; i < m; i++) {
    if (count[owner[i]] / m < 0.04) continue;
    const c = centres[owner[i]];
    dists.push(Math.sqrt((samples[i * 3] - c[0]) ** 2 + (samples[i * 3 + 1] - c[1]) ** 2 + (samples[i * 3 + 2] - c[2]) ** 2));
  }
  dists.sort((a, b) => a - b);
  const p90 = dists.length ? dists[Math.floor(dists.length * 0.9)] : 20;
  const threshold = Math.max(24, p90 * 1.6);
  const t2 = threshold * threshold;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    for (const c of live) {
      if ((r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2 <= t2) {
        out[i] = 1;
        break;
      }
    }
  }
  return out;
}

export interface GrabCutResult {
  /** 1 = backdrop, at the picture's full size. */
  backgroundMask: Uint8Array;
  workingSize: { width: number; height: number };
  /** Share of the picture kept as subject. */
  subjectFraction: number;
}

/** Bilinear read of a binary plane at a fractional position. */
function sample(plane: Uint8Array, w: number, h: number, fx: number, fy: number): number {
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(fy)));
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, fx - x0));
  const ty = Math.max(0, Math.min(1, fy - y0));
  return (plane[y0 * w + x0] * (1 - tx) + plane[y0 * w + x1] * tx) * (1 - ty) + (plane[y1 * w + x0] * (1 - tx) + plane[y1 * w + x1] * tx) * ty;
}

export function grabCutBackground(cv: Cv, img: Raster, partial: Partial<GrabCutOptions> = {}): GrabCutResult {
  const o: GrabCutOptions = { ...DEFAULT_GRABCUT, ...partial };
  const { width: W, height: H } = img;
  const scale = Math.min(1, o.maxSide / Math.max(W, H));
  const small = scale < 1 ? downscaleRgba(img, Math.max(8, Math.round(W * scale))) : img;
  const sw = small.width;
  const sh = small.height;

  const rgb = new Uint8Array(sw * sh * 3);
  for (let i = 0; i < sw * sh; i++) {
    rgb[i * 3] = small.data[i * 4];
    rgb[i * 3 + 1] = small.data[i * 4 + 1];
    rgb[i * 3 + 2] = small.data[i * 4 + 2];
  }
  const src = new cv.Mat(sh, sw, cv.CV_8UC3);
  src.data.set(rgb);
  const mask = new cv.Mat(sh, sw, cv.CV_8UC1);
  const bgd = new cv.Mat();
  const fgd = new cv.Mat();
  try {
    const m = mask.data;
    const prior = o.initialBackground ? new Uint8Array(0) : borderPrior(small);
    const r = o.rect ?? { x: Math.round(W * 0.03), y: Math.round(H * 0.03), w: Math.round(W * 0.94), h: Math.round(H * 0.94) };
    const rx0 = Math.floor((r.x / W) * sw);
    const ry0 = Math.floor((r.y / H) * sh);
    const rx1 = Math.ceil(((r.x + r.w) / W) * sw);
    const ry1 = Math.ceil(((r.y + r.h) / H) * sh);
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const i = y * sw + x;
        const inside = x >= rx0 && x < rx1 && y >= ry0 && y < ry1;
        if (!inside) m[i] = cv.GC_BGD;
        else if (o.initialBackground) {
          const fx = Math.min(W - 1, Math.floor(((x + 0.5) / sw) * W));
          const fy = Math.min(H - 1, Math.floor(((y + 0.5) / sh) * H));
          m[i] = o.initialBackground[fy * W + fx] ? cv.GC_PR_BGD : cv.GC_PR_FGD;
        } else m[i] = prior[i] ? cv.GC_PR_BGD : cv.GC_PR_FGD;
        if (o.hints) {
          const fx = Math.min(W - 1, Math.floor(((x + 0.5) / sw) * W));
          const fy = Math.min(H - 1, Math.floor(((y + 0.5) / sh) * H));
          const hv = o.hints[fy * W + fx];
          if (hv === HINT_KEEP) m[i] = cv.GC_FGD;
          else if (hv === HINT_ERASE) m[i] = cv.GC_BGD;
        }
      }
    }
    // GrabCut needs at least some sure-background and some possible-foreground pixels
    const rect = new cv.Rect(0, 0, sw, sh);
    (cv as unknown as { setRNGSeed?: (seed: number) => void }).setRNGSeed?.(o.seed);
    cv.grabCut(src, mask, rect, bgd, fgd, o.iterations, cv.GC_INIT_WITH_MASK);
    const res = mask.data;
    const smallFg = new Uint8Array(sw * sh);
    for (let i = 0; i < sw * sh; i++) smallFg[i] = res[i] === cv.GC_FGD || res[i] === cv.GC_PR_FGD ? 1 : 0;

    const bg = new Uint8Array(W * H);
    let fg = 0;
    for (let y = 0; y < H; y++) {
      const fy = ((y + 0.5) / H) * sh - 0.5;
      for (let x = 0; x < W; x++) {
        const v = sample(smallFg, sw, sh, ((x + 0.5) / W) * sw - 0.5, fy);
        if (v >= 0.5) fg++;
        else bg[y * W + x] = 1;
      }
    }
    // hints are exact at full size
    if (o.hints) {
      for (let i = 0; i < W * H; i++) {
        if (o.hints[i] === HINT_KEEP && bg[i]) {
          bg[i] = 0;
          fg++;
        } else if (o.hints[i] === HINT_ERASE && !bg[i]) {
          bg[i] = 1;
          fg--;
        }
      }
    }
    return { backgroundMask: bg, workingSize: { width: sw, height: sh }, subjectFraction: fg / (W * H) };
  } finally {
    src.delete();
    mask.delete();
    bgd.delete();
    fgd.delete();
  }
}
