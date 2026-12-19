/**
 * Pure-JS image resampling (no canvas), so results are identical in Node tests and in the
 * browser worker. Alpha-aware: colour is averaged in premultiplied space, so transparent
 * pixels never bleed a dark or white fringe into the artwork.
 */
export interface Raster {
  width: number;
  height: number;
  /** RGBA, straight (non-premultiplied) alpha. */
  data: Uint8ClampedArray;
}

/** Mitchell–Netravali (B = C = 1/3): crisp enough, and without the ringing halos of Catmull-Rom. */
function mitchell(x: number): number {
  const B = 1 / 3;
  const C = 1 / 3;
  x = Math.abs(x);
  if (x < 1) return ((12 - 9 * B - 6 * C) * x * x * x + (-18 + 12 * B + 6 * C) * x * x + (6 - 2 * B)) / 6;
  if (x < 2) return ((-B - 6 * C) * x * x * x + (6 * B + 30 * C) * x * x + (-12 * B - 48 * C) * x + (8 * B + 24 * C)) / 6;
  return 0;
}

interface Taps {
  /** First source index of each destination sample. */
  first: Int32Array;
  /** Number of taps of each destination sample. */
  count: Int32Array;
  /** Start of each destination sample's weights inside `weights`. */
  offset: Int32Array;
  weights: Float32Array;
}

function buildTaps(srcLen: number, dstLen: number): Taps {
  const scale = srcLen / dstLen;
  const filterScale = Math.max(1, scale);
  const support = 2 * filterScale;
  const first = new Int32Array(dstLen);
  const count = new Int32Array(dstLen);
  const offset = new Int32Array(dstLen);
  const maxTaps = Math.ceil(support * 2) + 2;
  const weights = new Float32Array(dstLen * maxTaps);
  for (let i = 0; i < dstLen; i++) {
    const center = (i + 0.5) * scale;
    let lo = Math.floor(center - support + 0.5);
    let hi = Math.floor(center + support + 0.5);
    if (lo < 0) lo = 0;
    if (hi > srcLen) hi = srcLen;
    if (hi <= lo) {
      lo = Math.min(srcLen - 1, Math.max(0, Math.floor(center)));
      hi = lo + 1;
    }
    const base = i * maxTaps;
    let sum = 0;
    const n = hi - lo;
    for (let k = 0; k < n; k++) {
      const w = mitchell((lo + k + 0.5 - center) / filterScale);
      weights[base + k] = w;
      sum += w;
    }
    if (Math.abs(sum) < 1e-9) {
      weights[base] = 1;
      for (let k = 1; k < n; k++) weights[base + k] = 0;
      sum = 1;
    }
    for (let k = 0; k < n; k++) weights[base + k] /= sum;
    first[i] = lo;
    count[i] = n;
    offset[i] = base;
  }
  return { first, count, offset, weights };
}

/** Resizes with Mitchell–Netravali (and proper area weighting when shrinking). */
export function resampleRaster(src: Raster, dstW: number, dstH: number): Raster {
  dstW = Math.max(1, Math.round(dstW));
  dstH = Math.max(1, Math.round(dstH));
  if (dstW === src.width && dstH === src.height) {
    return { width: dstW, height: dstH, data: new Uint8ClampedArray(src.data) };
  }
  const sw = src.width;
  const sh = src.height;
  const sd = src.data;
  const hx = buildTaps(sw, dstW);
  const vy = buildTaps(sh, dstH);
  const out = new Uint8ClampedArray(dstW * dstH * 4);

  // Horizontally resampled source rows (premultiplied floats), cached in a sliding window.
  const rows = new Map<number, Float32Array>();
  const pool: Float32Array[] = [];
  const rowLen = dstW * 4;

  const hrow = (sy: number): Float32Array => {
    let buf = rows.get(sy);
    if (buf) return buf;
    buf = pool.pop() ?? new Float32Array(rowLen);
    const rbase = sy * sw * 4;
    for (let x = 0; x < dstW; x++) {
      const n = hx.count[x];
      const f = hx.first[x];
      const wo = hx.offset[x];
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < n; k++) {
        const w = hx.weights[wo + k];
        const p = rbase + (f + k) * 4;
        const al = sd[p + 3];
        const wa = w * al;
        r += wa * sd[p];
        g += wa * sd[p + 1];
        b += wa * sd[p + 2];
        a += wa;
      }
      const o = x * 4;
      buf[o] = r;
      buf[o + 1] = g;
      buf[o + 2] = b;
      buf[o + 3] = a;
    }
    rows.set(sy, buf);
    return buf;
  };

  const acc = new Float32Array(rowLen);
  for (let y = 0; y < dstH; y++) {
    const f = vy.first[y];
    const n = vy.count[y];
    const wo = vy.offset[y];
    // Drop cached rows that no later destination row can need.
    for (const key of rows.keys()) {
      if (key < f) {
        pool.push(rows.get(key)!);
        rows.delete(key);
      }
    }
    acc.fill(0);
    for (let k = 0; k < n; k++) {
      const w = vy.weights[wo + k];
      const row = hrow(f + k);
      for (let i = 0; i < rowLen; i++) acc[i] += w * row[i];
    }
    const obase = y * dstW * 4;
    for (let x = 0; x < dstW; x++) {
      const i = x * 4;
      const a = acc[i + 3];
      const o = obase + i;
      if (a > 1e-6) {
        const inv = 1 / a;
        out[o] = acc[i] * inv;
        out[o + 1] = acc[i + 1] * inv;
        out[o + 2] = acc[i + 2] * inv;
        out[o + 3] = a;
      }
    }
  }
  return { width: dstW, height: dstH, data: out };
}

// ---------------------------------------------------------------------------
// Nearest-neighbour block detection ("pixel art" / enlarged screenshots)
// ---------------------------------------------------------------------------

export interface BlockInfo {
  /** Side of one enlarged source pixel, in image pixels (≥ 2). */
  size: number;
  /** Offset of the first block boundary on each axis (0 ≤ phase < size). */
  phaseX: number;
  phaseY: number;
}

/**
 * Finds out whether a picture is an integer nearest-neighbour enlargement of a much smaller one.
 * In such a picture, colour only ever changes on a regular grid. Detecting it lets us recover the
 * original pixels exactly instead of smoothing the blocks as if they were an edge.
 */
export function detectBlocks(img: Raster): BlockInfo | null {
  const { width: w, height: h, data } = img;
  if (w < 32 || h < 32) return null;
  const tx = new Float64Array(w + 1);
  const ty = new Float64Array(h + 1);
  const thr = 20;
  const rowStep = Math.max(1, Math.floor(h / 400));
  const colStep = Math.max(1, Math.floor(w / 400));
  let totalX = 0;
  let totalY = 0;
  const differs = (p: number, q: number) =>
    Math.abs(data[p] - data[q]) > thr ||
    Math.abs(data[p + 1] - data[q + 1]) > thr ||
    Math.abs(data[p + 2] - data[q + 2]) > thr ||
    Math.abs(data[p + 3] - data[q + 3]) > thr;
  for (let y = 0; y < h; y += rowStep) {
    const base = y * w * 4;
    for (let x = 1; x < w; x++) {
      if (differs(base + x * 4, base + (x - 1) * 4)) {
        tx[x]++;
        totalX++;
      }
    }
  }
  for (let x = 0; x < w; x += colStep) {
    for (let y = 1; y < h; y++) {
      if (differs((y * w + x) * 4, ((y - 1) * w + x) * 4)) {
        ty[y]++;
        totalY++;
      }
    }
  }
  const distinct = (t: Float64Array) => {
    let n = 0;
    for (let i = 0; i < t.length; i++) if (t[i] > 0) n++;
    return n;
  };
  if (totalX < 40 || totalY < 40 || distinct(tx) < 6 || distinct(ty) < 6) return null;

  const best = (t: Float64Array, total: number, k: number) => {
    const sums = new Float64Array(k);
    for (let i = 1; i < t.length; i++) sums[i % k] += t[i];
    let bi = 0;
    for (let i = 1; i < k; i++) if (sums[i] > sums[bi]) bi = i;
    return { frac: sums[bi] / total, phase: bi };
  };

  const kMax = Math.min(32, Math.floor(Math.min(w, h) / 8));
  for (let k = kMax; k >= 2; k--) {
    const bx = best(tx, totalX, k);
    const by = best(ty, totalY, k);
    if (bx.frac >= 0.97 && by.frac >= 0.97) return { size: k, phaseX: bx.phase, phaseY: by.phase };
  }
  return null;
}

/** Recovers the small original from a detected block enlargement (one pixel per block). */
export function deblock(img: Raster, info: BlockInfo): Raster {
  const k = info.size;
  const shiftX = (k - info.phaseX) % k;
  const shiftY = (k - info.phaseY) % k;
  const dw = Math.ceil((img.width + shiftX) / k);
  const dh = Math.ceil((img.height + shiftY) / k);
  const out = new Uint8ClampedArray(dw * dh * 4);
  for (let j = 0; j < dh; j++) {
    const y0 = Math.max(0, j * k - shiftY);
    const y1 = Math.min(img.height, (j + 1) * k - shiftY);
    const sy = Math.min(img.height - 1, (y0 + y1 - 1) >> 1);
    for (let i = 0; i < dw; i++) {
      const x0 = Math.max(0, i * k - shiftX);
      const x1 = Math.min(img.width, (i + 1) * k - shiftX);
      const sx = Math.min(img.width - 1, (x0 + x1 - 1) >> 1);
      const p = (sy * img.width + sx) * 4;
      const o = (j * dw + i) * 4;
      out[o] = img.data[p];
      out[o + 1] = img.data[p + 1];
      out[o + 2] = img.data[p + 2];
      out[o + 3] = img.data[p + 3];
    }
  }
  return { width: dw, height: dh, data: out };
}
