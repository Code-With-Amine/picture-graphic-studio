/**
 * Stage 5 — shape and curve reconstruction.
 *
 * Each boundary chain (a staircase of pixel corners) becomes a short list of lines, circular arcs and
 * cubic Béziers:
 *
 *   1. find true corners (large turning angle at a scale that ignores the staircase) and put them
 *      at the intersection of the two straight sides that meet there — sharp, not rounded;
 *   2. between corners, low-pass the staircase with a *shrink-free* Gaussian ("twicing": G·(2−G)),
 *      so circles stay the right size and small features are not eaten;
 *   3. fit cubic Béziers with Schneider's algorithm (least squares + Newton reparametrisation +
 *      recursive splitting at the worst point), which keeps anchor points few;
 *   4. recognise straight lines and true circular arcs, so squares, rounded rectangles and circles
 *      come out as exactly that.
 *
 * Everything works in working-pixel coordinates; scaling to the picture's own pixels happens when the
 * SVG is written.
 */
import { DX, DY, type Topology } from "./topology";

export type Seg =
  | { t: 0; x: number; y: number }
  | { t: 1; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  /** Circular arc (r) or, with ry/rot, an elliptical one. Angles in radians. */
  | { t: 2; r: number; ry?: number; rot?: number; large: 0 | 1; sweep: 0 | 1; x: number; y: number };

export interface ChainCurve {
  x0: number;
  y0: number;
  segs: Seg[];
}

export interface CurveParams {
  /** Smoothing scale of the staircase, in vertices (≈ pixels). */
  sigma: number;
  /** Maximum distance between the fitted curve and the smoothed boundary (working px). */
  tolerance: number;
  /** Turning angle (radians) above which a bend counts as a corner. */
  cornerAngle: number;
  /** Smoothing used only to measure turning angles. */
  cornerSigma: number;
  /** Half-window (vertices) for turning-angle measurement. */
  cornerWindow: number;
  /** Recognise lines and circular arcs. */
  shapes: boolean;
  /** Size of the picture (working px), bounds arc radii. */
  extent: number;
  /**
   * How much the picture was enlarged before tracing (1 = not at all). A staircase of enlarged pixels lies up to
   * 0.72 *source* pixels off the edge it was sampled from, which is 0.72 × this many working pixels.
   */
  stair?: number;
}

// ---------------------------------------------------------------------------
// Smoothing
// ---------------------------------------------------------------------------

function gaussianKernel(sigma: number): Float64Array {
  const R = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float64Array(R * 2 + 1);
  let sum = 0;
  for (let i = -R; i <= R; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k[i + R] = v;
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  return k;
}

/** One Gaussian pass. Open series are extended by odd reflection about the end points (which stay put); periodic ones wrap. */
function convolve(src: Float64Array, n: number, kernel: Float64Array, periodic: boolean, out: Float64Array) {
  const R = (kernel.length - 1) >> 1;
  const last = n - 1;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -R; k <= R; k++) {
      const j = i + k;
      let v: number;
      if (j >= 0 && j <= last) v = src[j];
      else if (periodic) v = src[((j % n) + n) % n];
      else if (j < 0) v = 2 * src[0] - src[Math.min(last, -j)];
      else v = 2 * src[last] - src[Math.max(0, 2 * last - j)];
      s += kernel[k + R] * v;
    }
    out[i] = s;
  }
}

/** Shrink-free low-pass: p ← G·p + G·(p − G·p). Curves keep their size; staircases disappear. */
export function smoothSeries(x: Float64Array, y: Float64Array, n: number, sigma: number, periodic: boolean): [Float64Array, Float64Array] {
  // Keep the kernel within the series so reflections never need to be repeated.
  const maxSigma = periodic ? n / 7 : (n - 1) / 3.2;
  const s = Math.min(sigma, maxSigma);
  if (s < 0.45 || n < 3) return [x.slice(0, n), y.slice(0, n)];
  const kernel = gaussianKernel(s);
  const out: Float64Array[] = [];
  for (const src of [x, y]) {
    const g1 = new Float64Array(n);
    convolve(src, n, kernel, periodic, g1);
    const res = new Float64Array(n);
    for (let i = 0; i < n; i++) res[i] = src[i] - g1[i];
    const g2 = new Float64Array(n);
    convolve(res, n, kernel, periodic, g2);
    for (let i = 0; i < n; i++) g1[i] += g2[i];
    out.push(g1);
  }
  return [out[0], out[1]];
}

// ---------------------------------------------------------------------------
// Corners
// ---------------------------------------------------------------------------

interface Corner {
  index: number;
  x: number;
  y: number;
}

function fitLine(x: number[], y: number[]): { cx: number; cy: number; dx: number; dy: number; rms: number } {
  const n = x.length;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    cx += x[i];
    cy += y[i];
  }
  cx /= n;
  cy /= n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - cx;
    const dy = y[i] - cy;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const dx = Math.cos(theta);
  const dy = Math.sin(theta);
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = (x[i] - cx) * -dy + (y[i] - cy) * dx;
    ss += d * d;
  }
  return { cx, cy, dx, dy, rms: Math.sqrt(ss / n) };
}

function detectCorners(X: Float64Array, Y: Float64Array, m: number, ring: boolean, P: CurveParams): Corner[] {
  const nS = ring ? m : m + 1;
  const win = P.cornerWindow;
  if (nS < 2 * win + 3) return [];
  const [sx, sy] = smoothSeries(X, Y, nS, P.cornerSigma, ring);
  const ang = new Float32Array(nS);
  const wrap = (i: number) => ((i % nS) + nS) % nS;
  for (let i = 0; i < nS; i++) {
    if (!ring && (i < win || i > nS - 1 - win)) continue;
    const ia = ring ? wrap(i - win) : i - win;
    const ib = ring ? wrap(i + win) : i + win;
    const ax = sx[i] - sx[ia];
    const ay = sy[i] - sy[ia];
    const bx = sx[ib] - sx[i];
    const by = sy[ib] - sy[i];
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la < 1e-9 || lb < 1e-9) continue;
    ang[i] = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb))));
  }
  const peaks: number[] = [];
  for (let i = 0; i < nS; i++) {
    const a = ang[i];
    if (a < P.cornerAngle) continue;
    let isMax = true;
    for (let k = 1; k <= win && isMax; k++) {
      const jl = ring ? wrap(i - k) : i - k;
      const jr = ring ? wrap(i + k) : i + k;
      // ties go to the first sample of a plateau
      if (jl >= 0 && ang[jl] >= a) isMax = false;
      if (jr < nS && ang[jr] > a) isMax = false;
    }
    if (isMax) peaks.push(i);
  }
  if (peaks.length === 0) return [];

  // Place each corner where its two straight sides intersect.
  const corners: Corner[] = [];
  for (let pi = 0; pi < peaks.length; pi++) {
    const c = peaks[pi];
    const prev = pi > 0 ? peaks[pi - 1] : ring ? peaks[peaks.length - 1] : -1;
    const next = pi < peaks.length - 1 ? peaks[pi + 1] : ring ? peaks[0] : -1;
    /** Samples available on one side of this corner before the next corner (or the end of the chain). */
    const room = (to: number, dir: number) => {
      if (to < 0) return dir < 0 ? c : nS - 1 - c;
      const d = dir < 0 ? c - to : to - c;
      return ring ? (d <= 0 ? d + nS : d) : Math.abs(to - c);
    };
    const gap = Math.max(2, Math.round(P.cornerSigma * 1.5));
    const span = Math.min(win * 4, Math.floor(room(prev, -1) * 0.7) - gap, Math.floor(room(next, 1) * 0.7) - gap);
    let X0 = sx[c];
    let Y0 = sy[c];
    if (span >= 4) {
      const lx: number[] = [];
      const ly: number[] = [];
      const rx: number[] = [];
      const ry: number[] = [];
      for (let k = gap; k <= gap + span; k++) {
        const il = ring ? wrap(c - k) : c - k;
        const ir = ring ? wrap(c + k) : c + k;
        if (il >= 0 && il < nS) {
          lx.push(X[il]);
          ly.push(Y[il]);
        }
        if (ir >= 0 && ir < nS) {
          rx.push(X[ir]);
          ry.push(Y[ir]);
        }
      }
      if (lx.length >= 4 && rx.length >= 4) {
        const a = fitLine(lx, ly);
        const b = fitLine(rx, ry);
        const cross = a.dx * b.dy - a.dy * b.dx;
        if (a.rms < 0.9 && b.rms < 0.9 && Math.abs(cross) > 0.26) {
          const t = ((b.cx - a.cx) * b.dy - (b.cy - a.cy) * b.dx) / cross;
          const ix = a.cx + a.dx * t;
          const iy = a.cy + a.dy * t;
          if (Math.hypot(ix - X0, iy - Y0) <= 0.75 * win + 1.5) {
            X0 = ix;
            Y0 = iy;
          }
        }
      }
    }
    corners.push({ index: c, x: X0, y: Y0 });
  }
  return corners;
}

// ---------------------------------------------------------------------------
// Schneider curve fitting
// ---------------------------------------------------------------------------

function bez(t: number, a: number, b: number, c: number, d: number) {
  const mt = 1 - t;
  return mt * mt * mt * a + 3 * mt * mt * t * b + 3 * mt * t * t * c + t * t * t * d;
}

interface Fit {
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
}

function chordParam(px: Float64Array, py: Float64Array, first: number, last: number): Float64Array {
  const n = last - first + 1;
  const u = new Float64Array(n);
  for (let i = 1; i < n; i++) u[i] = u[i - 1] + Math.hypot(px[first + i] - px[first + i - 1], py[first + i] - py[first + i - 1]);
  const total = u[n - 1] || 1;
  for (let i = 1; i < n; i++) u[i] /= total;
  return u;
}

function generateBezier(px: Float64Array, py: Float64Array, first: number, last: number, u: Float64Array, t1x: number, t1y: number, t2x: number, t2y: number): Fit {
  const n = last - first + 1;
  const p0x = px[first];
  const p0y = py[first];
  const p3x = px[last];
  const p3y = py[last];
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  for (let i = 0; i < n; i++) {
    const t = u[i];
    const mt = 1 - t;
    const b0 = mt * mt * mt;
    const b1 = 3 * mt * mt * t;
    const b2 = 3 * mt * t * t;
    const b3 = t * t * t;
    const a1x = t1x * b1;
    const a1y = t1y * b1;
    const a2x = t2x * b2;
    const a2y = t2y * b2;
    c00 += a1x * a1x + a1y * a1y;
    c01 += a1x * a2x + a1y * a2y;
    c11 += a2x * a2x + a2y * a2y;
    const tx = px[first + i] - (p0x * (b0 + b1) + p3x * (b2 + b3));
    const ty = py[first + i] - (p0y * (b0 + b1) + p3y * (b2 + b3));
    x0 += a1x * tx + a1y * ty;
    x1 += a2x * tx + a2y * ty;
  }
  const det = c00 * c11 - c01 * c01;
  const seg = Math.hypot(p3x - p0x, p3y - p0y);
  let al = 0;
  let ar = 0;
  if (Math.abs(det) > 1e-12) {
    al = (x0 * c11 - x1 * c01) / det;
    ar = (c00 * x1 - c01 * x0) / det;
  }
  const eps = 1e-6 * seg;
  if (al < eps || ar < eps) {
    al = ar = seg / 3;
  }
  return { c1x: p0x + t1x * al, c1y: p0y + t1y * al, c2x: p3x + t2x * ar, c2y: p3y + t2y * ar };
}

function maxError(px: Float64Array, py: Float64Array, first: number, last: number, f: Fit, u: Float64Array): { err: number; split: number } {
  let err = 0;
  let split = (first + last) >> 1;
  const p0x = px[first];
  const p0y = py[first];
  const p3x = px[last];
  const p3y = py[last];
  for (let i = first + 1; i < last; i++) {
    const t = u[i - first];
    const dx = bez(t, p0x, f.c1x, f.c2x, p3x) - px[i];
    const dy = bez(t, p0y, f.c1y, f.c2y, p3y) - py[i];
    const d = dx * dx + dy * dy;
    if (d >= err) {
      err = d;
      split = i;
    }
  }
  return { err, split };
}

function reparameterize(px: Float64Array, py: Float64Array, first: number, last: number, u: Float64Array, f: Fit): Float64Array {
  const n = last - first + 1;
  const out = new Float64Array(n);
  const p0x = px[first];
  const p0y = py[first];
  const p3x = px[last];
  const p3y = py[last];
  for (let i = 0; i < n; i++) {
    const t = u[i];
    const mt = 1 - t;
    const qx = bez(t, p0x, f.c1x, f.c2x, p3x);
    const qy = bez(t, p0y, f.c1y, f.c2y, p3y);
    // first and second derivatives
    const d1x = 3 * (mt * mt * (f.c1x - p0x) + 2 * mt * t * (f.c2x - f.c1x) + t * t * (p3x - f.c2x));
    const d1y = 3 * (mt * mt * (f.c1y - p0y) + 2 * mt * t * (f.c2y - f.c1y) + t * t * (p3y - f.c2y));
    const d2x = 6 * (mt * (f.c2x - 2 * f.c1x + p0x) + t * (p3x - 2 * f.c2x + f.c1x));
    const d2y = 6 * (mt * (f.c2y - 2 * f.c1y + p0y) + t * (p3y - 2 * f.c2y + f.c1y));
    const ex = qx - px[first + i];
    const ey = qy - py[first + i];
    const num = ex * d1x + ey * d1y;
    const den = d1x * d1x + d1y * d1y + ex * d2x + ey * d2y;
    const nu = Math.abs(den) > 1e-12 ? t - num / den : t;
    out[i] = Math.min(1, Math.max(0, nu));
  }
  out[0] = 0;
  out[n - 1] = 1;
  return out;
}

function unit(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y);
  return l < 1e-12 ? [0, 0] : [x / l, y / l];
}

function fitCubicRec(
  px: Float64Array,
  py: Float64Array,
  first: number,
  last: number,
  t1x: number,
  t1y: number,
  t2x: number,
  t2y: number,
  err2: number,
  out: Seg[],
  depth: number,
) {
  const n = last - first + 1;
  const p3x = px[last];
  const p3y = py[last];
  if (n <= 2) {
    out.push({ t: 0, x: p3x, y: p3y });
    return;
  }
  const p0x = px[first];
  const p0y = py[first];

  // Straight enough to be a line?
  const cx = p3x - p0x;
  const cy = p3y - p0y;
  const cl = Math.hypot(cx, cy);
  if (cl > 1e-9) {
    let worst = 0;
    for (let i = first + 1; i < last; i++) {
      const d = Math.abs((px[i] - p0x) * cy - (py[i] - p0y) * cx) / cl;
      if (d > worst) worst = d;
    }
    if (worst * worst <= err2 * 0.36) {
      out.push({ t: 0, x: p3x, y: p3y });
      return;
    }
  }
  if (n === 3 && depth > 0) {
    // Three points: a quadratic-looking bend; one cubic through the middle is exact enough.
  }

  let u = chordParam(px, py, first, last);
  let f = generateBezier(px, py, first, last, u, t1x, t1y, t2x, t2y);
  let { err, split } = maxError(px, py, first, last, f, u);
  if (err < err2) {
    out.push({ t: 1, x1: f.c1x, y1: f.c1y, x2: f.c2x, y2: f.c2y, x: p3x, y: p3y });
    return;
  }
  if (err < err2 * 9) {
    for (let it = 0; it < 4; it++) {
      const up = reparameterize(px, py, first, last, u, f);
      f = generateBezier(px, py, first, last, up, t1x, t1y, t2x, t2y);
      const r = maxError(px, py, first, last, f, up);
      err = r.err;
      split = r.split;
      u = up;
      if (err < err2) {
        out.push({ t: 1, x1: f.c1x, y1: f.c1y, x2: f.c2x, y2: f.c2y, x: p3x, y: p3y });
        return;
      }
    }
  }
  if (depth > 40 || last - first < 2) {
    out.push({ t: 1, x1: f.c1x, y1: f.c1y, x2: f.c2x, y2: f.c2y, x: p3x, y: p3y });
    return;
  }
  // Split at the worst point with a shared (smooth) tangent.
  split = Math.min(last - 1, Math.max(first + 1, split));
  const [tcx, tcy] = unit(px[split - 1] - px[split + 1], py[split - 1] - py[split + 1]);
  fitCubicRec(px, py, first, split, t1x, t1y, tcx, tcy, err2, out, depth + 1);
  fitCubicRec(px, py, split, last, -tcx, -tcy, t2x, t2y, err2, out, depth + 1);
}

/** Tangent at one end of a run, estimated from points at least `reach` away so staircase noise can't tilt it. */
function endTangent(px: Float64Array, py: Float64Array, n: number, atStart: boolean, reach: number): [number, number] {
  const o = atStart ? 0 : n - 1;
  const step = atStart ? 1 : -1;
  let j = o + step;
  while (j > 0 && j < n - 1 && Math.hypot(px[j] - px[o], py[j] - py[o]) < reach) j += step;
  j = Math.min(n - 1, Math.max(0, j));
  return unit(px[j] - px[o], py[j] - py[o]);
}

/** Fits one run of (already smoothed) points. tangents null → estimated from the end points. */
function fitRun(
  px: Float64Array,
  py: Float64Array,
  n: number,
  tol: number,
  tan1: [number, number] | null,
  tan2: [number, number] | null,
  out: Seg[],
) {
  if (n < 2) return;
  if (n === 2) {
    out.push({ t: 0, x: px[1], y: py[1] });
    return;
  }
  const reach = Math.max(1.5, tol * 2);
  const t1 = tan1 ?? endTangent(px, py, n, true, reach);
  const t2 = tan2 ?? endTangent(px, py, n, false, reach);
  fitCubicRec(px, py, 0, n - 1, t1[0], t1[1], t2[0], t2[1], tol * tol, out, 0);
}

// ---------------------------------------------------------------------------
// Post-processing: lines and arcs
// ---------------------------------------------------------------------------

/** Replaces flat cubics by lines and merges collinear neighbouring lines. */
function tidy(start: { x: number; y: number }, segs: Seg[], tol: number): Seg[] {
  const out: Seg[] = [];
  let px = start.x;
  let py = start.y;
  for (const s of segs) {
    let seg: Seg = s;
    if (s.t === 1) {
      const dx = s.x - px;
      const dy = s.y - py;
      const l = Math.hypot(dx, dy);
      if (l > 1e-9) {
        const d1 = Math.abs((s.x1 - px) * dy - (s.y1 - py) * dx) / l;
        const d2 = Math.abs((s.x2 - px) * dy - (s.y2 - py) * dx) / l;
        if (Math.max(d1, d2) <= tol * 0.12) seg = { t: 0, x: s.x, y: s.y };
      }
    }
    const prev = out[out.length - 1];
    if (seg.t === 0 && prev && prev.t === 0 && out.length >= 1) {
      // previous line starts at the point before it; collinear?
      const ox = out.length >= 2 ? endX(out[out.length - 2]) : start.x;
      const oy = out.length >= 2 ? endY(out[out.length - 2]) : start.y;
      const ax = prev.x - ox;
      const ay = prev.y - oy;
      const bx = seg.x - prev.x;
      const by = seg.y - prev.y;
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      if (la > 1e-9 && lb > 1e-9) {
        const cross = (ax * by - ay * bx) / (la * lb);
        const dot = ax * bx + ay * by;
        if (dot > 0 && Math.abs(cross) < 0.02 && Math.abs(cross) * Math.min(la, lb) < tol * 0.3) {
          out[out.length - 1] = { t: 0, x: seg.x, y: seg.y };
          px = seg.x;
          py = seg.y;
          continue;
        }
      }
    }
    out.push(seg);
    px = endX(seg);
    py = endY(seg);
  }
  return out;
}

function endX(s: Seg) {
  return s.x;
}
function endY(s: Seg) {
  return s.y;
}

/** Circle through three points; null when they are (nearly) collinear. */
function circle3(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): { x: number; y: number; r: number } | null {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  return { x: ux, y: uy, r: Math.hypot(ax - ux, ay - uy) };
}

/** Turns cubic segments that are truly circular (and bend noticeably) into SVG arcs. */
function detectArcs(start: { x: number; y: number }, segs: Seg[], tol: number, extent: number): Seg[] {
  const out: Seg[] = [];
  let px = start.x;
  let py = start.y;
  for (const s of segs) {
    if (s.t !== 1) {
      out.push(s);
      px = s.x;
      py = s.y;
      continue;
    }
    const mx = bez(0.5, px, s.x1, s.x2, s.x);
    const my = bez(0.5, py, s.y1, s.y2, s.y);
    const c = circle3(px, py, mx, my, s.x, s.y);
    let arc: Seg | null = null;
    if (c && c.r < extent * 0.8) {
      let dev = 0;
      for (const t of [0.125, 0.25, 0.375, 0.625, 0.75, 0.875]) {
        const qx = bez(t, px, s.x1, s.x2, s.x);
        const qy = bez(t, py, s.y1, s.y2, s.y);
        dev = Math.max(dev, Math.abs(Math.hypot(qx - c.x, qy - c.y) - c.r));
      }
      // also the tangent directions must agree with the circle's (so joins stay smooth)
      const a0 = Math.atan2(py - c.y, px - c.x);
      const am = Math.atan2(my - c.y, mx - c.x);
      const a1 = Math.atan2(s.y - c.y, s.x - c.x);
      const cross = (mx - px) * (s.y - my) - (my - py) * (s.x - mx);
      const sweep: 0 | 1 = cross > 0 ? 1 : 0;
      const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const span = sweep === 1 ? norm(a1 - a0) : norm(a0 - a1);
      const midSpan = sweep === 1 ? norm(am - a0) : norm(a0 - am);
      if (dev <= tol * 0.3 && midSpan < span && span >= (35 * Math.PI) / 180 && span <= (200 * Math.PI) / 180) {
        arc = { t: 2, r: c.r, large: span > Math.PI ? 1 : 0, sweep, x: s.x, y: s.y };
      }
    }
    out.push(arc ?? s);
    px = s.x;
    py = s.y;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Whole-shape recognition: circles, ellipses and single arcs
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;
/** Largest distance between a pixel-corner staircase and the straight or curved edge it was sampled from. */
const STAIR = 0.72;
const norm2pi = (a: number) => ((a % TAU) + TAU) % TAU;

/** Least-squares circle through the points (Kåsa / Bullock formulation). Null when they are collinear. */
function lsqCircle(x: ArrayLike<number>, y: ArrayLike<number>, n: number): { cx: number; cy: number; r: number } | null {
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let suu = 0;
  let suv = 0;
  let svv = 0;
  let suuu = 0;
  let svvv = 0;
  let suvv = 0;
  let svuu = 0;
  for (let i = 0; i < n; i++) {
    const u = x[i] - mx;
    const v = y[i] - my;
    suu += u * u;
    suv += u * v;
    svv += v * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-9 * (suu + svv + 1) ** 2) return null;
  const b1 = 0.5 * (suuu + suvv);
  const b2 = 0.5 * (svvv + svuu);
  const uc = (b1 * svv - b2 * suv) / det;
  const vc = (b2 * suu - b1 * suv) / det;
  const r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  return { cx: uc + mx, cy: vc + my, r };
}

/**
 * One SVG arc for a whole run of smoothed points, if the run really is a piece of a circle: the arc through
 * the run's exact end points, with the best-fit radius, must stay within half a tolerance of every point.
 */
export function arcOfRun(sx: Float64Array, sy: Float64Array, rx: Float64Array, ry: Float64Array, n: number, tol: number, extent: number, stair = 1): Seg | null {
  if (n < 8) return null;
  const x0 = sx[0];
  const y0 = sy[0];
  const x1 = sx[n - 1];
  const y1 = sy[n - 1];
  const chord = Math.hypot(x1 - x0, y1 - y0);
  if (chord < 4 * tol + 2) return null;
  const c = lsqCircle(sx, sy, n);
  if (!c || c.r > extent * 0.8 || c.r < chord / 2) return null;
  const mi = n >> 1;
  const sweep: 0 | 1 = (sx[mi] - x0) * (y1 - sy[mi]) - (sy[mi] - y0) * (x1 - sx[mi]) > 0 ? 1 : 0;
  const a0 = Math.atan2(y0 - c.cy, x0 - c.cx);
  const am = Math.atan2(sy[mi] - c.cy, sx[mi] - c.cx);
  const a1 = Math.atan2(y1 - c.cy, x1 - c.cx);
  const span = sweep === 1 ? norm2pi(a1 - a0) : norm2pi(a0 - a1);
  const midSpan = sweep === 1 ? norm2pi(am - a0) : norm2pi(a0 - am);
  if (!(midSpan < span) || span < (20 * Math.PI) / 180 || span > (340 * Math.PI) / 180) return null;
  const large: 0 | 1 = span > Math.PI ? 1 : 0;
  // centre of the arc SVG will actually draw
  const hx = (x0 - x1) / 2;
  const hy = (y0 - y1) / 2;
  const d = Math.hypot(hx, hy);
  const coef = (large === sweep ? -1 : 1) * (Math.sqrt(Math.max(0, c.r * c.r - d * d)) / d);
  const cx = coef * hy + (x0 + x1) / 2;
  const cy = -coef * hx + (y0 + y1) / 2;
  // A pixel-corner staircase lies up to ~0.72 px (half a pixel diagonal) off the true edge, so allow for that.
  let dev = 0;
  for (let i = 0; i < n; i++) dev = Math.max(dev, Math.abs(Math.hypot(rx[i] - cx, ry[i] - cy) - c.r));
  if (dev > STAIR * stair + 0.5 * tol) return null;
  return { t: 2, r: c.r, large, sweep, x: x1, y: y1 };
}

/**
 * A closed, smooth boundary that is an ellipse (or circle) to within a fraction of the tolerance becomes
 * exactly two arcs. The ellipse is found from the second moments of the enclosed area, then verified.
 */
export function ellipseOfRing(sx: Float64Array, sy: Float64Array, m: number, tol: number, stair = 1): ChainCurve | null {
  // sx/sy are the raw pixel-corner vertices of the ring: the area moments of that polygon are those of the pixels.
  if (m < 16) return null;
  let A = 0;
  let cxs = 0;
  let cys = 0;
  let Mxx = 0;
  let Myy = 0;
  let Mxy = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const cr = sx[i] * sy[j] - sx[j] * sy[i];
    A += cr;
    cxs += (sx[i] + sx[j]) * cr;
    cys += (sy[i] + sy[j]) * cr;
    Mxx += (sx[i] * sx[i] + sx[i] * sx[j] + sx[j] * sx[j]) * cr;
    Myy += (sy[i] * sy[i] + sy[i] * sy[j] + sy[j] * sy[j]) * cr;
    Mxy += (sx[i] * sy[j] + 2 * sx[i] * sy[i] + 2 * sx[j] * sy[j] + sx[j] * sy[i]) * cr;
  }
  A /= 2;
  if (Math.abs(A) < 30) return null;
  const cx = cxs / (6 * A);
  const cy = cys / (6 * A);
  const sxx = Mxx / (12 * A) - cx * cx;
  const syy = Myy / (12 * A) - cy * cy;
  const sxy = Mxy / (24 * A) - cx * cy;
  const tr = sxx + syy;
  const disc = Math.sqrt(Math.max(0, ((sxx - syy) / 2) ** 2 + sxy * sxy));
  const l1 = tr / 2 + disc;
  const l2 = tr / 2 - disc;
  if (l2 <= 0) return null;
  const a = 2 * Math.sqrt(l1);
  const b = 2 * Math.sqrt(l2);
  if (b < 4) return null;
  const phi = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  // verify: first-order distance to the ellipse for every boundary point
  let dev = 0;
  for (let i = 0; i < m; i++) {
    const dx = sx[i] - cx;
    const dy = sy[i] - cy;
    const u = dx * cp + dy * sp;
    const v = -dx * sp + dy * cp;
    const F = (u * u) / (a * a) + (v * v) / (b * b) - 1;
    const gx = (2 * u) / (a * a);
    const gy = (2 * v) / (b * b);
    const g = Math.hypot(gx, gy);
    dev = Math.max(dev, Math.abs(F) / (g || 1));
  }
  if (dev > STAIR * stair + 0.45 * tol) return null;
  const circle = a - b < 0.02 * a;
  const sweep: 0 | 1 = A > 0 ? 1 : 0;
  const r = circle ? (a + b) / 2 : a;
  const x0 = cx + a * cp;
  const y0 = cy + a * sp;
  const x1 = cx - a * cp;
  const y1 = cy - a * sp;
  const mk = (x: number, y: number): Seg => (circle ? { t: 2, r, large: 0, sweep, x, y } : { t: 2, r: a, ry: b, rot: phi, large: 0, sweep, x, y });
  return { x0, y0, segs: [mk(x1, y1), mk(x0, y0)] };
}

// ---------------------------------------------------------------------------
// Chain fitting
// ---------------------------------------------------------------------------

function subsample(x: Float64Array, y: Float64Array, n: number, step: number): [Float64Array, Float64Array, number] {
  if (step <= 1 || n <= 3) return [x, y, n];
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i += step) idx.push(i);
  idx.push(n - 1);
  // Never leave a tiny stub between the last two samples.
  if (idx.length >= 3 && idx[idx.length - 1] - idx[idx.length - 2] < step / 2) idx.splice(idx.length - 2, 1);
  const xs = new Float64Array(idx.length);
  const ys = new Float64Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    xs[i] = x[idx[i]];
    ys[i] = y[idx[i]];
  }
  return [xs, ys, idx.length];
}

/** Smooths and fits one pinned run (both end points are kept exactly). */
function fitPinnedRun(rx: Float64Array, ry: Float64Array, n: number, P: CurveParams, out: Seg[]) {
  if (n <= 2) {
    out.push({ t: 0, x: rx[n - 1], y: ry[n - 1] });
    return;
  }
  const [sx, sy] = smoothSeries(rx, ry, n, P.sigma, false);
  if (P.shapes) {
    const arc = arcOfRun(sx, sy, rx, ry, n, P.tolerance, P.extent, P.stair);
    if (arc) {
      out.push(arc);
      return;
    }
  }
  const step = Math.max(1, Math.floor(Math.min(P.sigma, (n - 1) / 6) / 2));
  const [qx, qy, qn] = subsample(sx, sy, n, step);
  fitRun(qx, qy, qn, P.tolerance, null, null, out);
}

export function fitChain(X: Float64Array, Y: Float64Array, nPts: number, ring: boolean, P: CurveParams): ChainCurve {
  const m = nPts - 1; // number of edges
  const finish = (x0: number, y0: number, segs: Seg[]): ChainCurve => {
    let s = tidy({ x: x0, y: y0 }, segs, P.tolerance);
    if (P.shapes) s = detectArcs({ x: x0, y: y0 }, s, P.tolerance, P.extent);
    return { x0, y0, segs: s };
  };

  if (!ring) {
    if (nPts <= 2) return { x0: X[0], y0: Y[0], segs: [{ t: 0, x: X[nPts - 1], y: Y[nPts - 1] }] };
    const corners = detectCorners(X, Y, m, false, P);
    const bounds = [0, ...corners.map((c) => c.index), m];
    const segs: Seg[] = [];
    for (let r = 0; r + 1 < bounds.length; r++) {
      const a = bounds[r];
      const b = bounds[r + 1];
      const len = b - a + 1;
      const rx = new Float64Array(len);
      const ry = new Float64Array(len);
      for (let k = 0; k < len; k++) {
        rx[k] = X[a + k];
        ry[k] = Y[a + k];
      }
      if (r > 0) {
        rx[0] = corners[r - 1].x;
        ry[0] = corners[r - 1].y;
      }
      if (r + 1 < bounds.length - 1) {
        rx[len - 1] = corners[r].x;
        ry[len - 1] = corners[r].y;
      }
      fitPinnedRun(rx, ry, len, P, segs);
    }
    return finish(X[0], Y[0], segs);
  }

  // ---- closed ring ----
  if (m < 10) {
    // Too small to smooth meaningfully: keep the exact polygon.
    const segs: Seg[] = [];
    for (let i = 1; i <= m; i++) segs.push({ t: 0, x: X[i], y: Y[i] });
    return finish(X[0], Y[0], segs);
  }
  const corners = detectCorners(X, Y, m, true, P);
  if (corners.length > 0) {
    const segs: Seg[] = [];
    const c0 = corners[0];
    for (let r = 0; r < corners.length; r++) {
      const ca = corners[r];
      const cb = corners[(r + 1) % corners.length];
      let len = cb.index - ca.index;
      if (len <= 0) len += m;
      const rx = new Float64Array(len + 1);
      const ry = new Float64Array(len + 1);
      for (let k = 0; k <= len; k++) {
        const i = (ca.index + k) % m;
        rx[k] = X[i];
        ry[k] = Y[i];
      }
      rx[0] = ca.x;
      ry[0] = ca.y;
      rx[len] = cb.x;
      ry[len] = cb.y;
      fitPinnedRun(rx, ry, len + 1, P, segs);
    }
    return finish(c0.x, c0.y, segs);
  }

  // Smooth ring: periodic smoothing, then two runs joined with matching tangents.
  const [sx, sy] = smoothSeries(X, Y, m, P.sigma, true);
  if (P.shapes) {
    const e = ellipseOfRing(X, Y, m, P.tolerance, P.stair);
    if (e) return e;
  }
  const step = Math.max(1, Math.floor(Math.min(P.sigma, m / 14) / 2));
  const idx: number[] = [];
  for (let i = 0; i < m; i += step) idx.push(i);
  const q = idx.length;
  if (q < 6) {
    const segs: Seg[] = [];
    for (let i = 1; i < q; i++) segs.push({ t: 0, x: sx[idx[i]], y: sy[idx[i]] });
    segs.push({ t: 0, x: sx[idx[0]], y: sy[idx[0]] });
    return finish(sx[idx[0]], sy[idx[0]], segs);
  }
  const half = q >> 1;
  const sampleAt = (k: number): [number, number] => {
    const i = idx[((k % q) + q) % q];
    return [sx[i], sy[i]];
  };
  const tangentAt = (k: number): [number, number] => {
    const [ax, ay] = sampleAt(k - 1);
    const [bx, by] = sampleAt(k + 1);
    return unit(bx - ax, by - ay);
  };
  const runPts = (a: number, b: number) => {
    const len = b - a + 1;
    const rx = new Float64Array(len);
    const ry = new Float64Array(len);
    for (let k = 0; k < len; k++) {
      const [x, y] = sampleAt(a + k);
      rx[k] = x;
      ry[k] = y;
    }
    return { rx, ry, len };
  };
  const segs: Seg[] = [];
  const t0 = tangentAt(0);
  const th = tangentAt(half);
  const r1 = runPts(0, half);
  fitRun(r1.rx, r1.ry, r1.len, P.tolerance, t0, [-th[0], -th[1]], segs);
  const r2 = runPts(half, q);
  fitRun(r2.rx, r2.ry, r2.len, P.tolerance, th, [-t0[0], -t0[1]], segs);
  const [x0, y0] = sampleAt(0);
  return finish(x0, y0, segs);
}

/**
 * Returns a function that fits chain `c` of the topology. Junction end points keep their exact
 * pixel-corner coordinates, so every shape that meets there agrees on where the junction is.
 */
export function makeChainFitter(t: Topology, P: CurveParams): (c: number) => ChainCurve {
  const W1 = t.width + 1;
  let bufX = new Float64Array(4096);
  let bufY = new Float64Array(4096);
  return (c: number) => {
    const a = t.chainStart[c];
    const b = t.chainStart[c + 1];
    const n = b - a;
    if (n > bufX.length) {
      bufX = new Float64Array(n * 2);
      bufY = new Float64Array(n * 2);
    }
    for (let i = 0; i < n; i++) {
      const v = t.pts[a + i];
      const x = v % W1;
      bufX[i] = x;
      bufY[i] = (v - x) / W1;
    }
    return fitChain(bufX, bufY, n, t.chainRing[c] === 1, P);
  };
}

export function fitAllChains(t: Topology, P: CurveParams): ChainCurve[] {
  const fit = makeChainFitter(t, P);
  const out: ChainCurve[] = new Array(t.chainCount);
  for (let c = 0; c < t.chainCount; c++) out[c] = fit(c);
  return out;
}

export function countNodes(curves: ChainCurve[]): number {
  let n = 0;
  for (const c of curves) n += c.segs.length;
  return n;
}

export { DX, DY };
