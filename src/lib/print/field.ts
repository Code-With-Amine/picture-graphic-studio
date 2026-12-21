/**
 * Offset fields. A sticker's silhouette is read from its alpha channel, resampled onto a
 * millimetre-true grid, cleaned (specks dropped, holes filled) and turned into a signed distance
 * field. Any outline at any distance — the border, the cut path, the print bleed, the keep-out
 * zone used for nesting — is then one contour of that single field, smooth by construction.
 */
import { classifyLoops, marchingSquares } from "./contour";
import { blurField, distanceToFeatures, signedDistance } from "./edt";
import type { Poly } from "./polygon";
import { clamp } from "./units";

export interface OffsetField {
  /** Millimetres per grid pixel. */
  s: number;
  width: number;
  height: number;
  /** The field itself, in grid pixels: negative inside the shape. */
  data: Float32Array;
  /** mm position of grid pixel (0,0)'s centre. */
  ox: number;
  oy: number;
  /** Outer boundaries of the region where the field is below `levelMm`, in mm. */
  contour(levelMm: number): Poly[];
}

function makeField(data: Float32Array, width: number, height: number, s: number, ox: number, oy: number): OffsetField {
  return {
    s,
    width,
    height,
    data,
    ox,
    oy,
    contour(levelMm: number): Poly[] {
      const loops = marchingSquares(data, width, height, levelMm / s);
      const { outer } = classifyLoops(loops, 2);
      return outer.map((p) => p.map((q) => ({ x: ox + q.x * s, y: oy + q.y * s })));
    },
  };
}

// ---------------------------------------------------------------------------
// Resampling
// ---------------------------------------------------------------------------

/** Halves a single-channel plane by averaging 2×2 blocks. */
function halve(src: Uint8Array, w: number, h: number): { data: Uint8Array; w: number; h: number } {
  const nw = Math.max(1, w >> 1);
  const nh = Math.max(1, h >> 1);
  const out = new Uint8Array(nw * nh);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      const x0 = Math.min(w - 1, x * 2);
      const y0 = Math.min(h - 1, y * 2);
      const x1 = Math.min(w - 1, x0 + 1);
      const y1 = Math.min(h - 1, y0 + 1);
      out[y * nw + x] = (src[y0 * w + x0] + src[y0 * w + x1] + src[y1 * w + x0] + src[y1 * w + x1] + 2) >> 2;
    }
  }
  return { data: out, w: nw, h: nh };
}

export function alphaPlane(rgba: ArrayLike<number>, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4 + 3];
  return out;
}

/** Samples a plane covering [0,widthMm]×[0,heightMm] at the centres of a grid (bilinear, 0 outside). */
function sampleToGrid(plane: Uint8Array, pw: number, ph: number, widthMm: number, heightMm: number, gw: number, gh: number, s: number, ox: number, oy: number): Uint8Array {
  const out = new Uint8Array(gw * gh);
  const kx = pw / widthMm;
  const ky = ph / heightMm;
  for (let j = 0; j < gh; j++) {
    const v = (oy + j * s) * ky - 0.5;
    const v0 = Math.floor(v);
    const fy = v - v0;
    for (let i = 0; i < gw; i++) {
      const u = (ox + i * s) * kx - 0.5;
      const u0 = Math.floor(u);
      const fx = u - u0;
      const at = (x: number, y: number) => (x < 0 || y < 0 || x >= pw || y >= ph ? 0 : plane[y * pw + x]);
      const a = at(u0, v0) * (1 - fx) + at(u0 + 1, v0) * fx;
      const b = at(u0, v0 + 1) * (1 - fx) + at(u0 + 1, v0 + 1) * fx;
      out[j * gw + i] = a * (1 - fy) + b * fy + 0.5;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Binary-mask clean-up
// ---------------------------------------------------------------------------

/** Removes 8-connected blobs smaller than `minPixels`, always keeping the largest one. */
export function removeSpecks(mask: Uint8Array, w: number, h: number, minPixels: number): number {
  if (minPixels <= 1) return 0;
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const blobs: Array<{ start: number; size: number }> = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    let sp = 0;
    stack[sp++] = i;
    seen[i] = 1;
    let size = 0;
    while (sp) {
      const p = stack[--sp];
      size++;
      const x = p % w;
      const y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (mask[q] && !seen[q]) {
            seen[q] = 1;
            stack[sp++] = q;
          }
        }
      }
    }
    blobs.push({ start: i, size });
  }
  if (blobs.length <= 1) return 0;
  let largest = blobs[0];
  for (const b of blobs) if (b.size > largest.size) largest = b;
  let removed = 0;
  for (const b of blobs) {
    if (b === largest || b.size >= minPixels) continue;
    // erase this blob
    let sp = 0;
    stack[sp++] = b.start;
    mask[b.start] = 0;
    while (sp) {
      const p = stack[--sp];
      const x = p % w;
      const y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (mask[q]) {
            mask[q] = 0;
            stack[sp++] = q;
          }
        }
      }
    }
    removed++;
  }
  return removed;
}

/** Fills every empty area that is not connected to the grid's border. */
export function fillHoles(mask: Uint8Array, w: number, h: number): number {
  const outside = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;
  const seed = (i: number) => {
    if (!mask[i] && !outside[i]) {
      outside[i] = 1;
      stack[sp++] = i;
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (sp) {
    const p = stack[--sp];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) seed(p - 1);
    if (x < w - 1) seed(p + 1);
    if (y > 0) seed(p - w);
    if (y < h - 1) seed(p + w);
  }
  let filled = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] && !outside[i]) {
      mask[i] = 1;
      filled++;
    }
  }
  return filled;
}

function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const d = distanceToFeatures(mask, w, h);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = d[i] <= r ? 1 : 0;
  return out;
}

function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const inv = new Uint8Array(mask.length);
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const d = distanceToFeatures(inv, w, h);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] && d[i] > r ? 1 : 0;
  return out;
}

/** Morphological closing then opening with radius `r` px: rounds every corner to at least `r`. */
export function smoothMask(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r < 0.75) return mask;
  const closed = erode(dilate(mask, w, h, r), w, h, r);
  return dilate(erode(closed, w, h, r), w, h, r);
}

// ---------------------------------------------------------------------------
// The field
// ---------------------------------------------------------------------------

export interface SubjectFieldOptions {
  /** Raster covering [0,widthMm]×[0,heightMm]. */
  alpha: Uint8Array;
  alphaWidth: number;
  alphaHeight: number;
  widthMm: number;
  heightMm: number;
  alphaThreshold: number;
  speckMm2: number;
  /** The largest outline distance that will be requested, so the grid is big enough. */
  maxLevelMm: number;
  /** Target resolution; automatically coarser for very large stickers. */
  mmPerPx?: number;
}

export interface SubjectField {
  field: OffsetField;
  mask: Uint8Array;
  subjectAreaMm2: number;
  specksRemoved: number;
  holesFilled: number;
}

const MAX_GRID_SIDE = 2400;

/** Signed distance field of the artwork's silhouette. */
export function buildSubjectField(o: SubjectFieldOptions): SubjectField {
  const pad = o.maxLevelMm + 3;
  const wantS = o.mmPerPx ?? 0.1;
  const s = Math.max(wantS, (Math.max(o.widthMm, o.heightMm) + 2 * pad) / MAX_GRID_SIDE);
  const gw = Math.ceil((o.widthMm + 2 * pad) / s);
  const gh = Math.ceil((o.heightMm + 2 * pad) / s);
  const ox = -pad + s / 2;
  const oy = -pad + s / 2;

  // shrink the alpha plane until one source pixel is no larger than two grid pixels
  let plane = o.alpha;
  let pw = o.alphaWidth;
  let ph = o.alphaHeight;
  while (pw / o.widthMm > 2 / s && pw > 2 && ph > 2) {
    const r = halve(plane, pw, ph);
    plane = r.data;
    pw = r.w;
    ph = r.h;
  }
  const grid = sampleToGrid(plane, pw, ph, o.widthMm, o.heightMm, gw, gh, s, ox, oy);
  const mask = new Uint8Array(gw * gh);
  const thr = clamp(o.alphaThreshold, 1, 255);
  for (let i = 0; i < mask.length; i++) mask[i] = grid[i] >= thr ? 1 : 0;

  const specksRemoved = removeSpecks(mask, gw, gh, Math.ceil(o.speckMm2 / (s * s)));
  const holesFilled = fillHoles(mask, gw, gh);
  let count = 0;
  for (let i = 0; i < mask.length; i++) count += mask[i];

  const sdf = blurField(signedDistance(mask, gw, gh), gw, gh, 0.8);
  return { field: makeField(sdf, gw, gh, s, ox, oy), mask, subjectAreaMm2: count * s * s, specksRemoved, holesFilled };
}

/**
 * The region within `levelMm` of the subject, smoothed to a minimum corner radius of `smoothMm` and
 * solid (no inner holes), as a new field. Its zero contour is the cut path.
 */
export function buildRegionField(base: OffsetField, levelMm: number, smoothMm: number): OffsetField {
  const { width: w, height: h, s } = base;
  const region = new Uint8Array(w * h);
  const lv = levelMm / s;
  for (let i = 0; i < region.length; i++) region[i] = base.data[i] < lv ? 1 : 0;
  const smooth = smoothMask(region, w, h, smoothMm / s);
  fillHoles(smooth, w, h);
  return makeField(blurField(signedDistance(smooth, w, h), w, h, 0.8), w, h, s, base.ox, base.oy);
}
