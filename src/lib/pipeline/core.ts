/**
 * Pure image → vector pipeline. No DOM / canvas usage here, so it runs in a
 * Web Worker and can be unit-tested in Node.
 *
 *   RGBA (already resampled to working size)
 *     → edge-aware smoothing (premultiplied gaussian-ish blur)
 *     → alpha cleanup (hard edges, no half-transparent fringes)
 *     → color quantization (k-means++ or brand palette snap)
 *     → despeckle (3×3 majority filter on color indices)
 *     → ImageTracer (contour tracing + line/spline fitting)
 *     → compact, grouped SVG markup
 */
import ImageTracer, { type ITColor, type ITOptions } from "imagetracerjs";
import type { DetailLevel, TraceSettings } from "./types";

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

type RGB = [number, number, number];

/** Working long-side size (px) + minimum path length per detail level. */
export const DETAIL_PRESETS: Record<DetailLevel, { longSide: number; pathOmit: number }> = {
  low: { longSide: 640, pathOmit: 16 },
  medium: { longSide: 896, pathOmit: 8 },
  high: { longSide: 1152, pathOmit: 4 },
};

export function workingSize(srcW: number, srcH: number, detail: DetailLevel) {
  const long = DETAIL_PRESETS[detail].longSide;
  const scale = long / Math.max(srcW, srcH);
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
    scale,
  };
}

/** Blur radius grows with upscale factor so big pixel blocks become round shapes. */
export function smoothingRadius(smoothness: number, upscale: number) {
  const t = Math.min(100, Math.max(0, smoothness)) / 100;
  const r = t * (1 + 0.55 * Math.max(1, upscale));
  return Math.min(14, Math.round(r));
}

// ---------------------------------------------------------------------------
// Smoothing
// ---------------------------------------------------------------------------

/** Separable box blur, applied 3× (≈ gaussian). Premultiplied alpha avoids dark halos. */
export function blurRGBA(img: RGBAImage, radius: number) {
  if (radius < 1) return;
  const { width: w, height: h, data } = img;
  const n = w * h;
  const buf = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3] / 255;
    buf[i * 4] = data[i * 4] * a;
    buf[i * 4 + 1] = data[i * 4 + 1] * a;
    buf[i * 4 + 2] = data[i * 4 + 2] * a;
    buf[i * 4 + 3] = data[i * 4 + 3];
  }
  const tmp = new Float32Array(n * 4);
  for (let pass = 0; pass < 3; pass++) {
    boxPass(buf, tmp, w, h, radius, true);
    boxPass(tmp, buf, w, h, radius, false);
  }
  for (let i = 0; i < n; i++) {
    const a = buf[i * 4 + 3];
    const k = a > 0 ? 255 / a : 0;
    data[i * 4] = buf[i * 4] * k;
    data[i * 4 + 1] = buf[i * 4 + 1] * k;
    data[i * 4 + 2] = buf[i * 4 + 2] * k;
    data[i * 4 + 3] = a;
  }
}

function boxPass(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horizontal: boolean) {
  const lines = horizontal ? h : w;
  const len = horizontal ? w : h;
  const step = horizontal ? 4 : w * 4;
  const inv = 1 / (2 * r + 1);
  for (let line = 0; line < lines; line++) {
    const base = horizontal ? line * w * 4 : line * 4;
    for (let c = 0; c < 4; c++) {
      // clamp-to-edge running sum
      let sum = 0;
      for (let k = -r; k <= r; k++) {
        const idx = Math.min(len - 1, Math.max(0, k));
        sum += src[base + idx * step + c];
      }
      for (let i = 0; i < len; i++) {
        dst[base + i * step + c] = sum * inv;
        const outIdx = Math.max(0, i - r);
        const inIdx = Math.min(len - 1, i + r + 1);
        sum += src[base + inIdx * step + c] - src[base + outIdx * step + c];
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Color quantization
// ---------------------------------------------------------------------------

// Perceptual-ish channel weights for RGB distance.
const WR = 2,
  WG = 4,
  WB = 3;

function dist2(r: number, g: number, b: number, c: RGB) {
  const dr = r - c[0],
    dg = g - c[1],
    db = b - c[2];
  return WR * dr * dr + WG * dg * dg + WB * db * db;
}

/** Deterministic PRNG so the same image + settings always gives the same graphic. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function kmeansPalette(
  img: RGBAImage,
  k: number,
  exclude?: Uint8Array,
  maxSamples = 24000,
  iterations = 14,
): RGB[] {
  const { data } = img;
  const n = img.width * img.height;
  const rand = mulberry32(1337);
  const samples: RGB[] = [];
  const stride = Math.max(1, Math.floor(n / maxSamples));
  for (let i = 0; i < n; i += stride) {
    const j = Math.min(n - 1, i + Math.floor(rand() * stride));
    if (data[j * 4 + 3] < 128) continue;
    if (exclude && exclude[j]) continue;
    samples.push([data[j * 4], data[j * 4 + 1], data[j * 4 + 2]]);
  }
  if (samples.length === 0) return [];

  // k-means++ seeding
  const centers: RGB[] = [samples[Math.floor(rand() * samples.length)].slice() as RGB];
  const d = new Float64Array(samples.length).fill(Infinity);
  while (centers.length < k) {
    const last = centers[centers.length - 1];
    let total = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      d[i] = Math.min(d[i], dist2(s[0], s[1], s[2], last));
      total += d[i];
    }
    if (total === 0) break; // fewer distinct colors than k
    let target = rand() * total;
    let pick = 0;
    for (; pick < samples.length - 1; pick++) {
      target -= d[pick];
      if (target <= 0) break;
    }
    centers.push(samples[pick].slice() as RGB);
  }

  // Lloyd iterations
  const assign = new Int32Array(samples.length);
  for (let it = 0; it < iterations; it++) {
    const acc = centers.map(() => [0, 0, 0, 0]);
    let moved = false;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      let best = 0,
        bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const dd = dist2(s[0], s[1], s[2], centers[c]);
        if (dd < bd) {
          bd = dd;
          best = c;
        }
      }
      if (assign[i] !== best) moved = true;
      assign[i] = best;
      const a = acc[best];
      a[0] += s[0];
      a[1] += s[1];
      a[2] += s[2];
      a[3]++;
    }
    for (let c = 0; c < centers.length; c++) {
      const a = acc[c];
      if (a[3] > 0) centers[c] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]];
    }
    if (!moved && it > 0) break;
  }
  return centers.map((c) => c.map((v) => Math.round(v)) as RGB);
}

export function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const v = parseInt(full.slice(0, 6), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHex([r, g, b]: RGB) {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * Maps every pixel to its nearest palette color. Returns an index map where
 * 255 = transparent. Uses a color cache because blurred images repeat colors a lot.
 */
export function mapToPalette(img: RGBAImage, palette: RGB[]): Uint8Array {
  const { data } = img;
  const n = img.width * img.height;
  const out = new Uint8Array(n);
  const cache = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (data[p + 3] < 128) {
      out[i] = 255;
      continue;
    }
    const r = data[p],
      g = data[p + 1],
      b = data[p + 2];
    const key = (r << 16) | (g << 8) | b;
    let idx = cache.get(key);
    if (idx === undefined) {
      let bd = Infinity;
      idx = 0;
      for (let c = 0; c < palette.length; c++) {
        const dd = dist2(r, g, b, palette[c]);
        if (dd < bd) {
          bd = dd;
          idx = c;
        }
      }
      cache.set(key, idx);
    }
    out[i] = idx;
  }
  return out;
}

/**
 * Marks "edge" pixels: where color changes a lot across roughly one source
 * pixel. These blended in-between pixels (blur, JPEG, antialiasing) are what
 * create halo rings, so they're excluded from palette picking and filled from
 * neighboring regions instead.
 */
export function edgeMask(img: RGBAImage, upscale: number, threshold = 30): Uint8Array {
  const { width: w, height: h, data } = img;
  const d = Math.max(1, Math.round(upscale * 1.6));
  const out = new Uint8Array(w * h);
  const norm = 1 / Math.sqrt(WR + WG + WB);
  const t2 = (threshold / norm) ** 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (data[p + 3] < 128) continue;
      const r = data[p],
        g = data[p + 1],
        b = data[p + 2];
      let maxd = 0;
      const nb = [
        [Math.min(w - 1, x + d), y],
        [Math.max(0, x - d), y],
        [x, Math.min(h - 1, y + d)],
        [x, Math.max(0, y - d)],
      ];
      for (const [nx, ny] of nb) {
        const q = (ny * w + nx) * 4;
        if (data[q + 3] < 128) continue;
        const dr = r - data[q],
          dg = g - data[q + 1],
          db = b - data[q + 2];
        maxd = Math.max(maxd, WR * dr * dr + WG * dg * dg + WB * db * db);
      }
      // Pixels in the middle of a transition differ from BOTH sides.
      if (maxd > t2) {
        let minSide = Infinity;
        for (const [ax, ay, bx, by] of [
          [Math.min(w - 1, x + d), y, Math.max(0, x - d), y],
          [x, Math.min(h - 1, y + d), x, Math.max(0, y - d)],
        ]) {
          const qa = (ay * w + ax) * 4,
            qb = (by * w + bx) * 4;
          const da =
            WR * (r - data[qa]) ** 2 + WG * (g - data[qa + 1]) ** 2 + WB * (b - data[qa + 2]) ** 2;
          const db2 =
            WR * (r - data[qb]) ** 2 + WG * (g - data[qb + 1]) ** 2 + WB * (b - data[qb + 2]) ** 2;
          minSide = Math.min(minSide, Math.max(Math.min(da, db2), 0));
        }
        out[y * w + x] = minSide > t2 * 0.15 || maxd > t2 * 4 ? 1 : 0;
      }
    }
  }
  return out;
}

const UNASSIGNED = 254;

/**
 * Fills UNASSIGNED pixels by growing neighboring regions inward, layer by layer.
 * Each edge pixel joins the adjacent region whose color it is closest to, so
 * boundaries land where the original edge was — with no halo color.
 */
export function growRegions(idx: Uint8Array, img: RGBAImage, palette: RGB[]) {
  const { width: w, height: h, data } = img;
  let frontier: number[] = [];
  const isFront = new Uint8Array(w * h);
  const pushNeighbors = (i: number, list: number[]) => {
    const x = i % w,
      y = (i - x) / w;
    if (x > 0) add(i - 1, list);
    if (x < w - 1) add(i + 1, list);
    if (y > 0) add(i - w, list);
    if (y < h - 1) add(i + w, list);
  };
  const add = (j: number, list: number[]) => {
    if (idx[j] === UNASSIGNED && !isFront[j]) {
      isFront[j] = 1;
      list.push(j);
    }
  };
  for (let i = 0; i < idx.length; i++) if (idx[i] !== UNASSIGNED) pushNeighbors(i, frontier);

  while (frontier.length) {
    const choices = new Uint8Array(frontier.length);
    for (let f = 0; f < frontier.length; f++) {
      const i = frontier[f];
      const x = i % w,
        y = (i - x) / w;
      const p = i * 4;
      let best = UNASSIGNED,
        bd = Infinity;
      const nbs = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nbs) {
        if (j < 0) continue;
        const l = idx[j];
        if (l === UNASSIGNED) continue;
        const dd = l === 255 ? 1e12 : dist2(data[p], data[p + 1], data[p + 2], palette[l]);
        if (dd < bd) {
          bd = dd;
          best = l;
        }
      }
      choices[f] = best;
    }
    const next: number[] = [];
    for (let f = 0; f < frontier.length; f++) idx[frontier[f]] = choices[f];
    for (let f = 0; f < frontier.length; f++) pushNeighbors(frontier[f], next);
    frontier = next;
  }
}

/**
 * Smooths region boundaries without inventing new colors: each color region is
 * blurred as its own soft mask and every pixel keeps the region with the highest
 * score. Pixel stair-steps become round curves, and no halo colors appear.
 */
export function smoothLabels(idx: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  if (radius < 1) return idx;
  const n = w * h;
  const labels = Array.from(new Set(idx));
  if (labels.length < 2) return idx;
  const best = new Float32Array(n).fill(-1);
  const out = new Uint8Array(n);
  const mask = new Float32Array(n);
  const tmp = new Float32Array(n);
  for (const label of labels) {
    for (let i = 0; i < n; i++) mask[i] = idx[i] === label ? 1 : 0;
    for (let pass = 0; pass < 3; pass++) {
      boxPass1(mask, tmp, w, h, radius, true);
      boxPass1(tmp, mask, w, h, radius, false);
    }
    for (let i = 0; i < n; i++) {
      if (mask[i] > best[i]) {
        best[i] = mask[i];
        out[i] = label;
      }
    }
  }
  return out;
}

function boxPass1(src: Float32Array, dst: Float32Array, w: number, h: number, r: number, horizontal: boolean) {
  const lines = horizontal ? h : w;
  const len = horizontal ? w : h;
  const step = horizontal ? 1 : w;
  const inv = 1 / (2 * r + 1);
  for (let line = 0; line < lines; line++) {
    const base = horizontal ? line * w : line;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[base + Math.min(len - 1, Math.max(0, k)) * step];
    for (let i = 0; i < len; i++) {
      dst[base + i * step] = sum * inv;
      sum += src[base + Math.min(len - 1, i + r + 1) * step] - src[base + Math.max(0, i - r) * step];
    }
  }
}

/** 3×3 majority filter: removes single stray pixels and jaggy 1px bumps. */
export function despeckle(idx: Uint8Array, w: number, h: number): Uint8Array {
  const out = idx.slice();
  const counts = new Uint8Array(256);
  const seen: number[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      seen.length = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const v = idx[(y + dy) * w + x + dx];
          if (counts[v] === 0) seen.push(v);
          counts[v]++;
        }
      }
      let best = idx[y * w + x],
        bc = 0;
      for (const v of seen) {
        if (counts[v] > bc) {
          bc = counts[v];
          best = v;
        }
        counts[v] = 0;
      }
      if (bc >= 5) out[y * w + x] = best;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tracing
// ---------------------------------------------------------------------------

export interface VectorizeOutput {
  inner: string;
  palette: string[];
  pathCount: number;
}

export function vectorize(
  img: RGBAImage,
  settings: TraceSettings,
  upscale: number,
  onStage?: (s: "smooth" | "quantize" | "trace" | "assemble") => void,
): VectorizeOutput {
  const { width: w, height: h } = img;

  // Light denoise only (JPEG blocks / grain) — strong blurring here would create halo colors.
  blurRGBA(img, settings.despeckle ? 1 : 0);

  onStage?.("quantize");
  // Edge pixels are excluded from color picking; if the image is mostly texture, use everything.
  let edges: Uint8Array | undefined = edgeMask(img, upscale);
  let edgeCount = 0;
  for (let i = 0; i < edges.length; i++) edgeCount += edges[i];
  if (edgeCount > edges.length * 0.6) edges = undefined;

  let palette: RGB[];
  if (settings.paletteMode === "brand" && settings.brandPalette.length > 0) {
    palette = settings.brandPalette.map(hexToRgb);
  } else {
    palette = kmeansPalette(img, Math.min(24, Math.max(2, Math.round(settings.colors))), edges);
  }
  let idx = mapToPalette(img, palette);
  if (edges) {
    for (let i = 0; i < idx.length; i++) if (edges[i] && idx[i] !== 255) idx[i] = UNASSIGNED;
    growRegions(idx, img, palette);
  }
  if (settings.despeckle) idx = despeckle(idx, w, h);

  onStage?.("smooth");
  idx = smoothLabels(idx, w, h, smoothingRadius(settings.smoothness, upscale));

  // Count coverage so big areas are drawn first and small details last (on top).
  const coverage = new Uint32Array(palette.length);
  let hasTransparent = false;
  for (let i = 0; i < idx.length; i++) {
    if (idx[i] === 255) hasTransparent = true;
    else coverage[idx[i]]++;
  }

  // Build an exact-color image for ImageTracer + matching palette.
  const tracerPal: ITColor[] = palette.map(([r, g, b]) => ({ r, g, b, a: 255 }));
  const transparentIndex = tracerPal.length;
  if (hasTransparent) tracerPal.push({ r: 0, g: 0, b: 0, a: 0 });
  const flat = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < idx.length; i++) {
    const c = tracerPal[idx[i] === 255 ? transparentIndex : idx[i]];
    flat[i * 4] = c.r;
    flat[i * 4 + 1] = c.g;
    flat[i * 4 + 2] = c.b;
    flat[i * 4 + 3] = c.a;
  }

  onStage?.("trace");
  const s = settings.smoothness / 100;
  const opts: ITOptions = {
    ltres: 0.6 + s * 1.6,
    qtres: 0.6 + s * 1.6,
    pathomit: DETAIL_PRESETS[settings.detail].pathOmit,
    rightangleenhance: s < 0.25,
    colorsampling: 0,
    numberofcolors: tracerPal.length,
    mincolorratio: 0,
    colorquantcycles: 1,
    layering: 0,
    strokewidth: 1, // same-color hairline stroke hides seams between shapes
    linefilter: s > 0.3,
    scale: 1,
    roundcoords: 1,
    viewbox: true,
    desc: false,
    blurradius: 0,
    pal: tracerPal,
  };
  const td = ImageTracer.imagedataToTracedata({ width: w, height: h, data: flat }, opts);
  const fullOpts = ImageTracer.checkoptions(opts);

  onStage?.("assemble");
  const order = palette
    .map((_, i) => i)
    .filter((i) => coverage[i] > 0)
    .sort((a, b) => coverage[b] - coverage[a]);

  let pathCount = 0;
  const groups: string[] = [];
  for (const li of order) {
    const layer = td.layers[li];
    if (!layer) continue;
    const ds: string[] = [];
    for (let p = 0; p < layer.length; p++) {
      if (layer[p].isholepath) continue;
      const str = ImageTracer.svgpathstring(td, li, p, fullOpts);
      const m = /d="([^"]+)"/.exec(str);
      if (m) ds.push(m[1].trim());
    }
    if (ds.length === 0) continue;
    pathCount += ds.length;
    const hex = rgbToHex(palette[li]);
    groups.push(
      `<g fill="${hex}" stroke="${hex}" stroke-width="1" stroke-linejoin="round">` +
        ds.map((d) => `<path d="${d}"/>`).join("") +
        `</g>`,
    );
  }

  return {
    inner: groups.join(""),
    palette: order.map((i) => rgbToHex(palette[i])),
    pathCount,
  };
}
