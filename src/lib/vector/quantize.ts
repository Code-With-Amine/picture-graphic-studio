/**
 * Stage 3 — colour segmentation.
 *
 *   1. sample the picture (leaving out anti-aliased "in-between" pixels and transparent ones),
 *   2. k-means++ clustering in OKLab,
 *   3. merge clusters that are perceptually close (this is what "colour reduction" controls),
 *   4. snap every flat cluster to its true colour (the mode), not an average polluted by noise,
 *   5. assign every pixel to its nearest palette colour; in-between pixels are instead *grown* from
 *      the regions beside them, so no halo colour is invented along an edge.
 */
import { hexToRgb, mulberry32, oklabToRgb, rgbToHex, rgbToOklab, rgbToOklabF } from "./color";
import type { Raster } from "./resample";
import type { VectorSettings } from "./types";

export const VOID = 255;
const UNASSIGNED = 254;
export const ALPHA_THRESHOLD = 128;
const MAX_SAMPLES = 36_000;

export interface Palette {
  n: number;
  /** OKLab ×100, three per colour. */
  lab: Float32Array;
  /** sRGB bytes, three per colour. */
  rgb: Uint8Array;
}

export function paletteHex(p: Palette): string[] {
  const out: string[] = [];
  for (let i = 0; i < p.n; i++) out.push(rgbToHex(p.rgb[i * 3], p.rgb[i * 3 + 1], p.rgb[i * 3 + 2]));
  return out;
}

export function paletteFromRgb(colors: [number, number, number][]): Palette {
  const n = colors.length;
  const lab = new Float32Array(n * 3);
  const rgb = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = colors[i][0];
    rgb[i * 3 + 1] = colors[i][1];
    rgb[i * 3 + 2] = colors[i][2];
    rgbToOklab(colors[i][0], colors[i][1], colors[i][2], lab, i * 3);
  }
  return { n, lab, rgb };
}

// ---------------------------------------------------------------------------
// Edge (anti-aliasing) mask
// ---------------------------------------------------------------------------

/**
 * Marks pixels that sit *between* two clearly different colours — the blended pixels of an
 * anti-aliased or blurred edge. They are not real colours of the artwork, so they are kept out of
 * palette training and re-assigned from their neighbours.
 */
export function edgeMask(img: Raster, stairScale: number): Uint8Array {
  const { width: w, height: h, data } = img;
  const out = new Uint8Array(w * h);
  const d = Math.max(1, Math.min(8, Math.round(stairScale * 1.5)));
  const T2 = 36 * 36; // squared RGB distance between the two sides that counts as a real edge
  const TAIL = 0.04; // within this share of the contrast from a side, a pixel still counts as that side's colour
  for (let y = 0; y < h; y++) {
    const yu = Math.max(0, y - d);
    const yd = Math.min(h - 1, y + d);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      if (data[p + 3] < ALPHA_THRESHOLD) continue;
      const xl = Math.max(0, x - d);
      const xr = Math.min(w - 1, x + d);
      // horizontal pair, then vertical pair
      for (let axis = 0; axis < 2; axis++) {
        const a = (axis === 0 ? y * w + xl : yu * w + x) * 4;
        const b = (axis === 0 ? y * w + xr : yd * w + x) * 4;
        if (data[a + 3] < ALPHA_THRESHOLD || data[b + 3] < ALPHA_THRESHOLD) continue;
        const vr = data[b] - data[a];
        const vg = data[b + 1] - data[a + 1];
        const vb = data[b + 2] - data[a + 2];
        const L2 = vr * vr + vg * vg + vb * vb;
        if (L2 < T2) continue;
        // Is p a blend of the two sides? (renderers blend anti-aliased pixels linearly in sRGB)
        const wr = data[p] - data[a];
        const wg = data[p + 1] - data[a + 1];
        const wb = data[p + 2] - data[a + 2];
        const t = (wr * vr + wg * vg + wb * vb) / L2;
        if (t < TAIL || t > 1 - TAIL) continue;
        const perp2 = wr * wr + wg * wg + wb * wb - t * t * L2;
        if (perp2 < 0.16 * L2) {
          out[i] = 1;
          break;
        }
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Palette training
// ---------------------------------------------------------------------------

interface Samples {
  lab: Float32Array;
  n: number;
}

function sampleLab(img: Raster, edges: Uint8Array | null): Samples {
  const { width: w, height: h, data } = img;
  const total = w * h;
  const stride = Math.max(1, Math.floor(total / MAX_SAMPLES));
  const rand = mulberry32(1337);
  const lab = new Float32Array(Math.ceil(total / stride) * 3 + 3);
  let n = 0;
  for (let i = 0; i < total; i += stride) {
    const j = Math.min(total - 1, i + Math.floor(rand() * stride));
    const p = j * 4;
    if (data[p + 3] < ALPHA_THRESHOLD) continue;
    if (edges && edges[j]) continue;
    rgbToOklab(data[p], data[p + 1], data[p + 2], lab, n * 3);
    n++;
  }
  return { lab, n };
}

function kmeans(s: Samples, k: number, rand: () => number, iterations = 14) {
  const { lab, n } = s;
  const centers = new Float32Array(k * 3);
  const d2 = new Float32Array(n).fill(Infinity);
  const first = Math.floor(rand() * n);
  centers[0] = lab[first * 3];
  centers[1] = lab[first * 3 + 1];
  centers[2] = lab[first * 3 + 2];
  let have = 1;
  // k-means++ seeding: each new seed is drawn with probability ∝ squared distance to the nearest seed.
  while (have < k) {
    const c = (have - 1) * 3;
    let total = 0;
    for (let i = 0; i < n; i++) {
      const dl = lab[i * 3] - centers[c];
      const da = lab[i * 3 + 1] - centers[c + 1];
      const db = lab[i * 3 + 2] - centers[c + 2];
      const dd = dl * dl + da * da + db * db;
      if (dd < d2[i]) d2[i] = dd;
      total += d2[i];
    }
    if (total < 1e-4) break; // fewer distinct colours than k
    let target = rand() * total;
    let pick = n - 1;
    for (let i = 0; i < n; i++) {
      target -= d2[i];
      if (target <= 0) {
        pick = i;
        break;
      }
    }
    centers[have * 3] = lab[pick * 3];
    centers[have * 3 + 1] = lab[pick * 3 + 1];
    centers[have * 3 + 2] = lab[pick * 3 + 2];
    have++;
  }
  const kk = have;
  const assign = new Int32Array(n);
  const counts = new Int32Array(kk);
  const sums = new Float64Array(kk * 3);
  for (let it = 0; it < iterations; it++) {
    counts.fill(0);
    sums.fill(0);
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const l = lab[i * 3];
      const a = lab[i * 3 + 1];
      const b = lab[i * 3 + 2];
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < kk; c++) {
        const dl = l - centers[c * 3];
        const da = a - centers[c * 3 + 1];
        const db = b - centers[c * 3 + 2];
        const dd = dl * dl + da * da + db * db;
        if (dd < bd) {
          bd = dd;
          best = c;
        }
      }
      if (assign[i] !== best) moved++;
      assign[i] = best;
      counts[best]++;
      sums[best * 3] += l;
      sums[best * 3 + 1] += a;
      sums[best * 3 + 2] += b;
    }
    for (let c = 0; c < kk; c++) {
      if (counts[c] > 0) {
        centers[c * 3] = sums[c * 3] / counts[c];
        centers[c * 3 + 1] = sums[c * 3 + 1] / counts[c];
        centers[c * 3 + 2] = sums[c * 3 + 2] / counts[c];
      }
    }
    if (moved === 0 && it > 0) break;
  }
  return { centers, counts, k: kk };
}

/** Repeatedly merges the closest pair of colours until every pair is at least `tau` apart. */
function mergeClose(centers: Float32Array, counts: Int32Array, k: number, tau: number) {
  const c = Array.from({ length: k }, (_, i) => [centers[i * 3], centers[i * 3 + 1], centers[i * 3 + 2], counts[i]]);
  for (;;) {
    let bi = -1;
    let bj = -1;
    let bd = tau;
    for (let i = 0; i < c.length; i++) {
      for (let j = i + 1; j < c.length; j++) {
        const d = Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1], c[i][2] - c[j][2]);
        if (d < bd) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
    }
    if (bi < 0) break;
    const a = c[bi];
    const b = c[bj];
    const tot = Math.max(1, a[3] + b[3]);
    a[0] = (a[0] * a[3] + b[0] * b[3]) / tot;
    a[1] = (a[1] * a[3] + b[1] * b[3]) / tot;
    a[2] = (a[2] * a[3] + b[2] * b[3]) / tot;
    a[3] = a[3] + b[3];
    c.splice(bj, 1);
  }
  return c;
}

/** Moves a flat cluster's centre to the most common colour inside it instead of the (noisier) mean. */
function snapToMode(s: Samples, c: number[], radius: number): number[] {
  let cl = c[0];
  let ca = c[1];
  let cb = c[2];
  const r2 = radius * radius;
  for (let it = 0; it < 5; it++) {
    let sl = 0;
    let sa = 0;
    let sb = 0;
    let cnt = 0;
    for (let i = 0; i < s.n; i++) {
      const dl = s.lab[i * 3] - cl;
      const da = s.lab[i * 3 + 1] - ca;
      const db = s.lab[i * 3 + 2] - cb;
      if (dl * dl + da * da + db * db <= r2) {
        sl += s.lab[i * 3];
        sa += s.lab[i * 3 + 1];
        sb += s.lab[i * 3 + 2];
        cnt++;
      }
    }
    if (cnt < 3) break;
    const nl = sl / cnt;
    const na = sa / cnt;
    const nb = sb / cnt;
    if (Math.hypot(nl - cl, na - ca, nb - cb) < 0.05) {
      cl = nl;
      ca = na;
      cb = nb;
      break;
    }
    cl = nl;
    ca = na;
    cb = nb;
  }
  return [cl, ca, cb, c[3]];
}

/** Colour-merge distance (ΔE ×100) for the "colour reduction" slider. */
export function mergeDistance(settings: Pick<VectorSettings, "colorMode" | "colorReduction">): number {
  if (settings.colorMode === "original") return 1.6;
  return 2.5 + (settings.colorReduction / 100) * 13.5;
}

export function buildPalette(img: Raster, edges: Uint8Array | null, settings: VectorSettings): Palette {
  if (settings.colorMode === "custom" && settings.customPalette.length >= 1) {
    return paletteFromRgb(settings.customPalette.map(hexToRgb));
  }

  let s = sampleLab(img, edges);
  // Mostly-edge pictures (photos, gradients): train on everything instead.
  if (s.n < 200 && edges) s = sampleLab(img, null);
  if (s.n === 0) return paletteFromRgb([[0, 0, 0]]);

  const rand = mulberry32(7);
  const k = Math.min(settings.maxColors, Math.max(1, s.n));
  const km = kmeans(s, k, rand);
  const tau = mergeDistance(settings);
  const merged = mergeClose(km.centers, km.counts, km.k, tau);

  // Final assignment to learn each merged colour's true population, then snap flat colours to their mode.
  const cnt = new Float64Array(merged.length);
  for (let i = 0; i < s.n; i++) {
    let best = 0;
    let bd = Infinity;
    for (let c = 0; c < merged.length; c++) {
      const dl = s.lab[i * 3] - merged[c][0];
      const da = s.lab[i * 3 + 1] - merged[c][1];
      const db = s.lab[i * 3 + 2] - merged[c][2];
      const dd = dl * dl + da * da + db * db;
      if (dd < bd) {
        bd = dd;
        best = c;
      }
    }
    cnt[best]++;
  }
  const snapRadius = Math.max(2.2, Math.min(4, tau * 0.5));
  const snapped = merged
    .map((c, i) => ({ c: [c[0], c[1], c[2], cnt[i]], n: cnt[i] }))
    .filter((e) => e.n > 0)
    .map((e) => {
      const m = snapToMode(s, e.c, snapRadius);
      // Only accept the mode when it really is where this colour lives (a tight, flat cluster).
      let within = 0;
      const r2 = snapRadius * snapRadius * 2.25;
      for (let i = 0; i < s.n; i++) {
        const dl = s.lab[i * 3] - m[0];
        const da = s.lab[i * 3 + 1] - m[1];
        const db = s.lab[i * 3 + 2] - m[2];
        if (dl * dl + da * da + db * db <= r2) within++;
      }
      return within >= e.n * 0.55 ? { c: m, n: e.n } : e;
    })
    .sort((a, b) => b.n - a.n);

  const rgb: [number, number, number][] = snapped.map((e) => oklabToRgb(e.c[0], e.c[1], e.c[2]));
  return paletteFromRgb(rgb);
}

// ---------------------------------------------------------------------------
// Assignment
// ---------------------------------------------------------------------------

/** Small open-addressing cache from packed RGB to palette index. */
class ColorCache {
  private readonly keys: Int32Array;
  private readonly vals: Uint8Array;
  private readonly mask: number;
  private used = 0;
  private readonly limit: number;
  constructor(bits = 20) {
    const size = 1 << bits;
    this.keys = new Int32Array(size).fill(-1);
    this.vals = new Uint8Array(size);
    this.mask = size - 1;
    this.limit = size >> 1;
  }
  get(key: number): number {
    let h = Math.imul(key, 0x9e3779b1) >>> 12 & this.mask;
    for (;;) {
      const k = this.keys[h];
      if (k === key) return this.vals[h];
      if (k === -1) return -1;
      h = (h + 1) & this.mask;
    }
  }
  set(key: number, v: number) {
    if (this.used >= this.limit) return;
    let h = Math.imul(key, 0x9e3779b1) >>> 12 & this.mask;
    for (;;) {
      const k = this.keys[h];
      if (k === -1) {
        this.keys[h] = key;
        this.vals[h] = v;
        this.used++;
        return;
      }
      if (k === key) return;
      h = (h + 1) & this.mask;
    }
  }
}

function nearest(pal: Palette, l: number, a: number, b: number): number {
  let best = 0;
  let bd = Infinity;
  const lab = pal.lab;
  for (let c = 0; c < pal.n; c++) {
    const dl = l - lab[c * 3];
    const da = a - lab[c * 3 + 1];
    const db = b - lab[c * 3 + 2];
    const dd = dl * dl + da * da + db * db;
    if (dd < bd) {
      bd = dd;
      best = c;
    }
  }
  return best;
}

/**
 * Maps every pixel to a palette index (VOID for transparent). In-between pixels flagged in `edges`
 * are filled afterwards by growing the neighbouring regions inwards, layer by layer: each joins the
 * adjacent region whose colour is closest to its own, so the boundary lands exactly where the
 * original edge was and there is no halo.
 */
export function assignLabels(img: Raster, pal: Palette, edges: Uint8Array | null): Uint8Array {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const labels = new Uint8Array(n);
  const cache = new ColorCache();
  const lab = new Float32Array(3);
  let anyAssigned = false;
  let anyEdge = false;

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (data[p + 3] < ALPHA_THRESHOLD) {
      labels[i] = VOID;
      continue;
    }
    if (edges && edges[i]) {
      labels[i] = UNASSIGNED;
      anyEdge = true;
      continue;
    }
    const key = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2];
    let idx = cache.get(key);
    if (idx < 0) {
      rgbToOklab(data[p], data[p + 1], data[p + 2], lab);
      idx = nearest(pal, lab[0], lab[1], lab[2]);
      cache.set(key, idx);
    }
    labels[i] = idx;
    anyAssigned = true;
  }

  if (anyEdge) {
    if (!anyAssigned) {
      // Everything is "edge" (texture): fall back to plain nearest-colour.
      for (let i = 0; i < n; i++) {
        if (labels[i] !== UNASSIGNED) continue;
        const p = i * 4;
        rgbToOklab(data[p], data[p + 1], data[p + 2], lab);
        labels[i] = nearest(pal, lab[0], lab[1], lab[2]);
      }
    } else {
      growRegions(labels, img, pal);
    }
  }
  return labels;
}

function growRegions(labels: Uint8Array, img: Raster, pal: Palette) {
  const { width: w, height: h, data } = img;
  const n = w * h;
  let frontier = new Int32Array(n);
  let next = new Int32Array(n);
  const mark = new Uint8Array(n);
  let fc = 0;
  const isSource = (j: number) => labels[j] !== UNASSIGNED && labels[j] !== VOID;

  for (let i = 0; i < n; i++) {
    if (labels[i] !== UNASSIGNED) continue;
    const x = i % w;
    const y = (i - x) / w;
    if ((x > 0 && isSource(i - 1)) || (x < w - 1 && isSource(i + 1)) || (y > 0 && isSource(i - w)) || (y < h - 1 && isSource(i + w))) {
      mark[i] = 1;
      frontier[fc++] = i;
    }
  }
  const lab = new Float32Array(3);
  const choice = new Uint8Array(n);
  while (fc > 0) {
    for (let f = 0; f < fc; f++) {
      const i = frontier[f];
      const x = i % w;
      const y = (i - x) / w;
      const p = i * 4;
      rgbToOklab(data[p], data[p + 1], data[p + 2], lab);
      let best = UNASSIGNED;
      let bd = Infinity;
      for (let k = 0; k < 4; k++) {
        const j = k === 0 ? (x > 0 ? i - 1 : -1) : k === 1 ? (x < w - 1 ? i + 1 : -1) : k === 2 ? (y > 0 ? i - w : -1) : y < h - 1 ? i + w : -1;
        if (j < 0 || !isSource(j)) continue;
        const l = labels[j];
        const dl = lab[0] - pal.lab[l * 3];
        const da = lab[1] - pal.lab[l * 3 + 1];
        const db = lab[2] - pal.lab[l * 3 + 2];
        const dd = dl * dl + da * da + db * db;
        if (dd < bd) {
          bd = dd;
          best = l;
        }
      }
      choice[i] = best;
    }
    let nc = 0;
    for (let f = 0; f < fc; f++) labels[frontier[f]] = choice[frontier[f]];
    for (let f = 0; f < fc; f++) {
      const i = frontier[f];
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0 && labels[i - 1] === UNASSIGNED && !mark[i - 1]) {
        mark[i - 1] = 1;
        next[nc++] = i - 1;
      }
      if (x < w - 1 && labels[i + 1] === UNASSIGNED && !mark[i + 1]) {
        mark[i + 1] = 1;
        next[nc++] = i + 1;
      }
      if (y > 0 && labels[i - w] === UNASSIGNED && !mark[i - w]) {
        mark[i - w] = 1;
        next[nc++] = i - w;
      }
      if (y < h - 1 && labels[i + w] === UNASSIGNED && !mark[i + w]) {
        mark[i + w] = 1;
        next[nc++] = i + w;
      }
    }
    const t = frontier;
    frontier = next;
    next = t;
    fc = nc;
  }
  // Anything unreachable (an edge island surrounded by transparency): plain nearest colour.
  for (let i = 0; i < n; i++) {
    if (labels[i] !== UNASSIGNED) continue;
    const p = i * 4;
    rgbToOklabF(data[p], data[p + 1], data[p + 2], lab);
    labels[i] = nearest(pal, lab[0], lab[1], lab[2]);
  }
}
