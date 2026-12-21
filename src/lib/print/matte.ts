/**
 * Background removal for pictures that have no transparency (JPEGs, flat PNGs).
 *
 * The same idea as the Picture Graphic Studio's own background step — the colour that dominates the
 * picture's border, plus colours within a tolerance of it, flood-filled inwards — measured with the
 * Studio's perceptual colour distance (OKLab ΔE, so "6" means the same thing in both). On top of that
 * come the things a sticker needs and a vectoriser does not: soft anti-aliased edges instead of a
 * stair-stepped mask, the background's colour spill taken out of the edge pixels, specks dropped, and
 * hand-painted "keep" / "erase" hints that win over the automatic decision.
 */
import { deltaE, rgbToOklab } from "../vector/color";
import { labelComponents } from "../vector/segment";
import { VOID } from "../vector/quantize";
import type { Raster } from "./types";

/** Values in a hint plane: what the administrator painted over a pixel. */
export const HINT_NONE = 0;
export const HINT_KEEP = 1;
export const HINT_ERASE = 2;

export interface MatteOptions {
  /** ΔE within which a pixel is "the background colour". */
  tolerance: number;
  /** Wider tolerance for pixels that continue a smooth gradient out of known background. */
  gradientTolerance: number;
  /** Largest colour step between neighbours that still counts as a smooth gradient. */
  gradientStep: number;
  /** Painted hints (HINT_*), one byte per pixel, or null. */
  hints: Uint8Array | null;
  /** Smaller isolated specks of artwork (pixels) are dropped. */
  minSpeckPx: number;
  /** Soft, colour-decontaminated edges (otherwise a hard cut). */
  softEdge: boolean;
}

export const DEFAULT_MATTE: MatteOptions = { tolerance: 6, gradientTolerance: 14, gradientStep: 3, hints: null, minSpeckPx: 0, softEdge: true };

export interface BackgroundCluster {
  rgb: [number, number, number];
  lab: [number, number, number];
  /** Share of the sampled border pixels this colour accounts for. */
  share: number;
}

export interface MatteResult {
  /** The picture with its background made transparent. */
  raster: Raster;
  /** 1 = background, per pixel (the hard decision before soft edges). */
  backgroundMask: Uint8Array;
  clusters: BackgroundCluster[];
  /** Share of the border that has the dominant colour(s): 1 = a perfectly flat backdrop. */
  uniformity: number;
  /** Typical colour difference between the artwork's rim and the backdrop (ΔE). */
  edgeContrast: number;
  removedFraction: number;
  /** 0–1: how far the automatic result can be trusted. */
  confidence: number;
  recommendation: "good" | "review" | "complex";
  notes: string[];
}

// ---------------------------------------------------------------------------
// Colour lookups
// ---------------------------------------------------------------------------

/** OKLab of an 8-bit colour, memoised on 6 bits per channel (the tolerance dwarfs the 2-level error). */
class LabCache {
  private readonly t = new Float32Array(262144 * 3).fill(NaN);
  at(r: number, g: number, b: number): number {
    const key = (((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2)) * 3;
    if (Number.isNaN(this.t[key])) rgbToOklab(((r >> 2) << 2) | 2, ((g >> 2) << 2) | 2, ((b >> 2) << 2) | 2, this.t, key);
    return key;
  }
  get table(): Float32Array {
    return this.t;
  }
}

function labOf(r: number, g: number, b: number): [number, number, number] {
  const o = [0, 0, 0];
  rgbToOklab(r, g, b, o, 0);
  return [o[0], o[1], o[2]];
}

/** Greedy clustering of sampled colours into up to `max` groups that each hold at least `minShare` of them. */
function clusterColors(samples: Array<[number, number, number]>, tol: number, max: number, minShare: number): BackgroundCluster[] {
  const out: BackgroundCluster[] = [];
  let rest = samples;
  const total = samples.length;
  if (!total) return out;
  for (let k = 0; k < max && rest.length; k++) {
    // densest colour by a coarse histogram, then refine
    const bins = new Map<number, number>();
    for (const [r, g, b] of rest) {
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      bins.set(key, (bins.get(key) ?? 0) + 1);
    }
    let best = -1;
    let bestN = 0;
    for (const [key, n] of bins) {
      if (n > bestN) {
        best = key;
        bestN = n;
      }
    }
    let c: [number, number, number] = [((best >> 10) << 3) | 4, (((best >> 5) & 31) << 3) | 4, ((best & 31) << 3) | 4];
    let lab = labOf(c[0], c[1], c[2]);
    let members: Array<[number, number, number]> = [];
    for (let it = 0; it < 3; it++) {
      members = rest.filter(([r, g, b]) => deltaE(labOf(r, g, b), 0, lab, 0) <= tol);
      if (!members.length) break;
      c = [0, 1, 2].map((ch) => Math.round(members.reduce((s, m) => s + m[ch], 0) / members.length)) as [number, number, number];
      lab = labOf(c[0], c[1], c[2]);
    }
    if (members.length / total < minShare) break;
    out.push({ rgb: c, lab, share: members.length / total });
    const memberSet = new Set(members);
    rest = rest.filter((s) => !memberSet.has(s));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The matte
// ---------------------------------------------------------------------------

function sampleRing(img: Raster, ring: number): Array<[number, number, number]> {
  const { width: w, height: h, data } = img;
  const out: Array<[number, number, number]> = [];
  const take = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (data[i + 3] >= 16) out.push([data[i], data[i + 1], data[i + 2]]);
  };
  const r = Math.min(ring, Math.floor(Math.min(w, h) / 2));
  // thin the ring on big pictures: 4000 samples are plenty to find the dominant colours
  const stepX = Math.max(1, Math.floor((2 * w) / 2000));
  const stepY = Math.max(1, Math.floor((2 * h) / 2000));
  for (let k = 0; k < r; k++) {
    for (let x = 0; x < w; x += stepX) {
      take(x, k);
      take(x, h - 1 - k);
    }
    for (let y = r; y < h - r; y += stepY) {
      take(k, y);
      take(w - 1 - k, y);
    }
  }
  return out;
}

export function estimateBackground(img: Raster, tolerance = DEFAULT_MATTE.tolerance): { clusters: BackgroundCluster[]; uniformity: number } {
  const clusters = clusterColors(sampleRing(img, 2), tolerance, 4, 0.06);
  return { clusters, uniformity: clusters.reduce((s, c) => s + c.share, 0) };
}

/** Marks the background: seeds on the border (and on "erase" hints), grown through similar colour. */
function floodBackground(img: Raster, clusters: BackgroundCluster[], opts: MatteOptions): Uint8Array {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const B = new Uint8Array(n);
  const hints = opts.hints;
  const cache = new LabCache();
  const lab = cache.table;
  const labs = clusters.map((c) => c.lab);

  const dist = (i: number): number => {
    const o = cache.at(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    let best = Infinity;
    for (const l of labs) {
      const dl = lab[o] - l[0];
      const da = lab[o + 1] - l[1];
      const db = lab[o + 2] - l[2];
      const d = Math.sqrt(dl * dl + da * da + db * db);
      if (d < best) best = d;
    }
    return best;
  };
  const step = (i: number, j: number): number => {
    const a = cache.at(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const b = cache.at(data[j * 4], data[j * 4 + 1], data[j * 4 + 2]);
    const dl = lab[a] - lab[b];
    const da = lab[a + 1] - lab[b + 1];
    const db = lab[a + 2] - lab[b + 2];
    return Math.sqrt(dl * dl + da * da + db * db);
  };

  const stack = new Int32Array(n);
  let sp = 0;
  const seed = (i: number) => {
    if (B[i] || (hints && hints[i] === HINT_KEEP)) return;
    B[i] = 1;
    stack[sp++] = i;
  };
  const isTransparent = (i: number) => data[i * 4 + 3] < 16;

  // already-transparent pixels are background; so are painted "erase" pixels
  for (let i = 0; i < n; i++) if (isTransparent(i) || (hints && hints[i] === HINT_ERASE)) seed(i);
  if (labs.length) {
    const edge = (i: number) => {
      if (!B[i] && dist(i) <= opts.tolerance) seed(i);
    };
    for (let x = 0; x < w; x++) {
      edge(x);
      edge((h - 1) * w + x);
    }
    for (let y = 1; y < h - 1; y++) {
      edge(y * w);
      edge(y * w + w - 1);
    }
  }
  const grow = (i: number, j: number) => {
    if (B[j] || (hints && hints[j] === HINT_KEEP)) return;
    const d = dist(j);
    if (d <= opts.tolerance || (d <= opts.gradientTolerance && step(i, j) <= opts.gradientStep)) {
      B[j] = 1;
      stack[sp++] = j;
    }
  };
  while (sp > 0) {
    const i = stack[--sp];
    const x = i % w;
    if (x > 0) grow(i, i - 1);
    if (x < w - 1) grow(i, i + 1);
    if (i >= w) grow(i, i - w);
    if (i < n - w) grow(i, i + w);
  }
  return B;
}

/** Steps from the boundary, inside each side: dS for artwork pixels, dB for background pixels (capped). */
function boundaryDepths(B: Uint8Array, w: number, h: number, maxD: number): { dS: Uint8Array; dB: Uint8Array } {
  const n = w * h;
  const dS = new Uint8Array(n);
  const dB = new Uint8Array(n);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    const x = i % w;
    const me = B[i];
    const opp = (j: number) => B[j] !== me;
    if ((x > 0 && opp(i - 1)) || (x < w - 1 && opp(i + 1)) || (i >= w && opp(i - w)) || (i < n - w && opp(i + w))) {
      (me ? dB : dS)[i] = 1;
      q[tail++] = i;
    }
  }
  while (head < tail) {
    const i = q[head++];
    const d = (B[i] ? dB : dS)[i];
    if (d >= maxD) continue;
    const arr = B[i] ? dB : dS;
    const x = i % w;
    const visit = (j: number) => {
      if (B[j] === B[i] && arr[j] === 0) {
        arr[j] = d + 1;
        q[tail++] = j;
      }
    };
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < n - w) visit(i + w);
  }
  return { dS, dB };
}

export interface ComposeStats {
  bandPixels: number;
  specksRemoved: number;
}

/**
 * Turns a hard background mask into a finished cut-out: soft edges from the colours themselves, the
 * background's spill removed from the rim, tiny specks dropped, "keep" hints honoured.
 */
export function composeMatte(img: Raster, B: Uint8Array, clusters: BackgroundCluster[], opts: MatteOptions): { raster: Raster; stats: ComposeStats } {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const out = new Uint8ClampedArray(data);
  const alpha = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) alpha[i] = B[i] ? 0 : 255;
  const hints = opts.hints;
  const stats: ComposeStats = { bandPixels: 0, specksRemoved: 0 };

  if (opts.softEdge) {
    const { dS, dB } = boundaryDepths(B, w, h, 4);
    const fallbackBg = clusters[0]?.rgb ?? null;
    const mean = (x: number, y: number, r: number, want: (j: number) => boolean): [number, number, number, number] => {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let c = 0;
      for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) {
        for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) {
          const j = yy * w + xx;
          if (!want(j)) continue;
          sr += data[j * 4];
          sg += data[j * 4 + 1];
          sb += data[j * 4 + 2];
          c++;
        }
      }
      return [sr, sg, sb, c];
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const inS = !B[i];
        const depth = inS ? dS[i] : dB[i];
        if (depth === 0 || depth > 2) continue;
        if (hints && hints[i] !== HINT_NONE) continue;
        // artwork colour F: interior pixels near this one; background colour G: clean background near it
        let F: [number, number, number, number] | null = null;
        for (const [r, minDepth] of [[3, 3], [5, 3], [5, 2], [5, 1]] as const) {
          const m = mean(x, y, r, (j) => !B[j] && dS[j] >= minDepth && !(hints && hints[j] === HINT_ERASE));
          if (m[3] > 0) {
            F = m;
            break;
          }
        }
        let G: [number, number, number, number] | null = null;
        for (const [r, minDepth] of [[3, 2], [5, 2], [5, 1]] as const) {
          const m = mean(x, y, r, (j) => !!B[j] && dB[j] >= minDepth);
          if (m[3] > 0) {
            G = m;
            break;
          }
        }
        if (!F) continue;
        const f = [F[0] / F[3], F[1] / F[3], F[2] / F[3]];
        const g = G ? [G[0] / G[3], G[1] / G[3], G[2] / G[3]] : fallbackBg;
        if (!g) continue;
        stats.bandPixels++;
        const dx = f[0] - g[0];
        const dy = f[1] - g[1];
        const dz = f[2] - g[2];
        const len2 = dx * dx + dy * dy + dz * dz;
        if (len2 < 30 * 30) continue; // too little contrast to tell artwork from backdrop: keep the hard decision
        const cr = data[i * 4];
        const cg = data[i * 4 + 1];
        const cb = data[i * 4 + 2];
        let a = ((cr - g[0]) * dx + (cg - g[1]) * dy + (cb - g[2]) * dz) / len2;
        a = a < 0.08 ? 0 : a > 0.96 ? 1 : a;
        alpha[i] = Math.round(a * 255);
        if (a > 0 && a < 1) {
          // take the backdrop's colour out of the rim: F = (C − (1 − a)·G) / a, or the artwork's own colour when a is small
          if (a >= 0.6) {
            out[i * 4] = Math.max(0, Math.min(255, Math.round((cr - (1 - a) * g[0]) / a)));
            out[i * 4 + 1] = Math.max(0, Math.min(255, Math.round((cg - (1 - a) * g[1]) / a)));
            out[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((cb - (1 - a) * g[2]) / a)));
          } else {
            out[i * 4] = Math.round(f[0]);
            out[i * 4 + 1] = Math.round(f[1]);
            out[i * 4 + 2] = Math.round(f[2]);
          }
        }
      }
    }
  }
  if (hints) {
    for (let i = 0; i < n; i++) {
      if (hints[i] === HINT_KEEP) alpha[i] = 255;
      else if (hints[i] === HINT_ERASE) alpha[i] = 0;
    }
  }
  // drop specks of artwork
  if (opts.minSpeckPx > 0) {
    const labels = new Uint8Array(n);
    for (let i = 0; i < n; i++) labels[i] = alpha[i] >= 128 ? 0 : VOID;
    const comps = labelComponents(labels, w, h);
    const keep = new Uint8Array(comps.count);
    for (let c = 0; c < comps.count; c++) keep[c] = comps.area[c] >= opts.minSpeckPx ? 1 : 0;
    // the largest piece always stays, so a tiny artwork is never wiped out
    let big = 0;
    for (let c = 1; c < comps.count; c++) if (comps.area[c] > comps.area[big]) big = c;
    if (comps.count) keep[big] = 1;
    for (let i = 0; i < n; i++) {
      const c = comps.comp[i];
      if (c >= 0 && !keep[c] && !(hints && hints[i] === HINT_KEEP)) {
        alpha[i] = 0;
        stats.specksRemoved++;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const orig = data[i * 4 + 3];
    out[i * 4 + 3] = orig === 255 ? alpha[i] : Math.min(orig, alpha[i]);
  }
  return { raster: { width: w, height: h, data: out }, stats };
}

/** Removes a flat or smoothly shaded backdrop. */
export function removeFlatBackground(img: Raster, partial: Partial<MatteOptions> = {}): MatteResult {
  const opts: MatteOptions = { ...DEFAULT_MATTE, ...partial };
  const { width: w, height: h, data } = img;
  const n = w * h;
  const notes: string[] = [];
  const { clusters, uniformity } = estimateBackground(img, opts.tolerance);

  // colours the administrator painted as background count as backdrop colours too
  const all = clusters.slice();
  if (opts.hints) {
    const samples: Array<[number, number, number]> = [];
    const stride = Math.max(1, Math.floor(n / 4000));
    for (let i = 0; i < n; i += stride) if (opts.hints[i] === HINT_ERASE) samples.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
    for (const c of clusterColors(samples, opts.tolerance, 3, 0.15)) if (!all.some((a) => deltaE(a.lab, 0, c.lab, 0) <= opts.tolerance)) all.push({ ...c, share: 0 });
  }

  const B = floodBackground(img, all, opts);
  let removed = 0;
  for (let i = 0; i < n; i++) removed += B[i];
  const removedFraction = removed / n;

  // contrast of the artwork's rim against the backdrop
  const { dS } = boundaryDepths(B, w, h, 1);
  const contrasts: number[] = [];
  const stride = Math.max(1, Math.floor(n / 30000));
  for (let i = 0; i < n; i += stride) {
    if (dS[i] !== 1 || B[i]) continue;
    let best = Infinity;
    const l = labOf(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    for (const c of all) best = Math.min(best, deltaE(l, 0, c.lab, 0));
    contrasts.push(best);
  }
  contrasts.sort((a, b) => a - b);
  const edgeContrast = contrasts.length ? contrasts[Math.floor(contrasts.length / 2)] : 0;

  const { raster, stats } = composeMatte(img, B, all, { ...opts, minSpeckPx: opts.minSpeckPx || Math.max(12, Math.round(n * 0.0002)) });

  // how much to trust it
  let confidence = 0.5 * uniformity + 0.35 * Math.min(1, edgeContrast / 25) + (removedFraction > 0.03 && removedFraction < 0.95 ? 0.15 : 0);
  if (!all.length) {
    notes.push("The picture's edges do not share one background colour, so there is nothing to remove automatically.");
    confidence = 0;
  } else {
    if (uniformity < 0.7) notes.push(`Only ${Math.round(uniformity * 100)}% of the picture's edge is one background colour — the backdrop may be a photo or a pattern.`);
    if (edgeContrast < 12 && contrasts.length) notes.push("The artwork's rim is close to the background colour in places; check the edges for bites taken out of it.");
    if (removedFraction < 0.03) notes.push("Hardly anything was removed.");
    if (removedFraction > 0.95) notes.push("Almost the whole picture was removed — the artwork may be the same colour as its background.");
  }
  confidence = Math.max(0, Math.min(1, confidence));
  return {
    raster,
    backgroundMask: B,
    clusters: all,
    uniformity,
    edgeContrast,
    removedFraction,
    confidence,
    recommendation: confidence >= 0.8 ? "good" : confidence >= 0.5 ? "review" : "complex",
    notes: [...notes, ...(stats.specksRemoved ? [`${stats.specksRemoved} stray pixels were cleaned away.`] : [])],
  };
}

/** Applies the administrator's brush strokes on top of an existing cut-out (no re-detection). */
export function applyHints(cutout: Raster, hints: Uint8Array): Raster {
  const out = new Uint8ClampedArray(cutout.data);
  for (let i = 0; i < hints.length; i++) {
    if (hints[i] === HINT_ERASE) out[i * 4 + 3] = 0;
  }
  return { width: cutout.width, height: cutout.height, data: out };
}
