/**
 * Plain 2-D geometry for outlines: areas, transforms, simplification, smooth Bézier loops and the
 * distance tests used to prove that nothing overlaps. No DOM, no dependencies.
 */

export interface Pt {
  x: number;
  y: number;
}
export type Poly = Pt[];

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** [a b c d e f]: x' = a·x + c·y + e, y' = b·x + d·y + f (the PDF / canvas convention). */
export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function translation(dx: number, dy: number): Matrix {
  return [1, 0, 0, 1, dx, dy];
}

/** Rotation by `deg` (clockwise on a y-down page) about (cx, cy). */
export function rotation(deg: number, cx = 0, cy = 0): Matrix {
  const t = (deg * Math.PI) / 180;
  const c = Math.round(Math.cos(t) * 1e12) / 1e12;
  const s = Math.round(Math.sin(t) * 1e12) / 1e12;
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
}

/** The matrix that applies `first`, then `second`. */
export function chain(first: Matrix, second: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = first;
  const [a2, b2, c2, d2, e2, f2] = second;
  return [a2 * a1 + c2 * b1, b2 * a1 + d2 * b1, a2 * c1 + c2 * d1, b2 * c1 + d2 * d1, a2 * e1 + c2 * f1 + e2, b2 * e1 + d2 * f1 + f2];
}

export function applyMatrix(m: Matrix, p: Pt): Pt {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

export const transformPoly = (p: Poly, m: Matrix): Poly => p.map((q) => applyMatrix(m, q));

export function signedArea(p: Poly): number {
  let s = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % n];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}
export const area = (p: Poly) => Math.abs(signedArea(p));

export function polyBounds(p: Poly): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const q of p) {
    if (q.x < minX) minX = q.x;
    if (q.y < minY) minY = q.y;
    if (q.x > maxX) maxX = q.x;
    if (q.y > maxY) maxY = q.y;
  }
  return { minX, minY, maxX, maxY };
}

export function polysBounds(ps: Poly[]): Box {
  const b: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of ps) {
    const q = polyBounds(p);
    b.minX = Math.min(b.minX, q.minX);
    b.minY = Math.min(b.minY, q.minY);
    b.maxX = Math.max(b.maxX, q.maxX);
    b.maxY = Math.max(b.maxY, q.maxY);
  }
  return b;
}

export const boxesNear = (a: Box, b: Box, gap: number) =>
  a.minX - gap <= b.maxX && b.minX - gap <= a.maxX && a.minY - gap <= b.maxY && b.minY - gap <= a.maxY;

/** Even-odd point-in-polygon. */
export function pointInPolygon(x: number, y: number, p: Poly): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i];
    const b = p[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function pointSegDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + t * dx - px;
  const qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

/** True when the closed segments AB and CD share a point. */
export function segmentsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o1 = orient(a.x, a.y, b.x, b.y, c.x, c.y);
  const o2 = orient(a.x, a.y, b.x, b.y, d.x, d.y);
  const o3 = orient(c.x, c.y, d.x, d.y, a.x, a.y);
  const o4 = orient(c.x, c.y, d.x, d.y, b.x, b.y);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  const on = (p: Pt, q: Pt, r: Pt, o: number) => o === 0 && Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
  return on(a, b, c, o1) || on(a, b, d, o2) || on(c, d, a, o3) || on(c, d, b, o4);
}

/** True when a closed polygon crosses itself (a figure-eight, a bow-tie…). O(n²); fine for outlines. */
export function selfIntersects(p: Poly): boolean {
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours through the closing edge
      if (segmentsIntersect(a, b, p[j], p[(j + 1) % n])) return true;
    }
  }
  return false;
}

/**
 * Smallest distance between two closed polygons; 0 when their outlines touch or cross, or when one
 * contains the other. `stopBelow` ends the search early once the answer is known to be that small.
 */
export function polygonDistance(a: Poly, b: Poly, stopBelow = 0): number {
  const na = a.length;
  const nb = b.length;
  if (na === 0 || nb === 0) return Infinity;
  if (pointInPolygon(a[0].x, a[0].y, b) || pointInPolygon(b[0].x, b[0].y, a)) return 0;
  let best = Infinity;
  const limit = stopBelow * stopBelow;
  for (let i = 0; i < na; i++) {
    const p = a[i];
    const q = a[(i + 1) % na];
    for (let j = 0; j < nb; j++) {
      const r = b[j];
      const s = b[(j + 1) % nb];
      if (segmentsIntersect(p, q, r, s)) return 0;
      const d = Math.min(pointSegDist2(p.x, p.y, r.x, r.y, s.x, s.y), pointSegDist2(q.x, q.y, r.x, r.y, s.x, s.y), pointSegDist2(r.x, r.y, p.x, p.y, q.x, q.y), pointSegDist2(s.x, s.y, p.x, p.y, q.x, q.y));
      if (d < best) {
        best = d;
        if (best <= limit) return Math.sqrt(best);
      }
    }
  }
  return Math.sqrt(best);
}

/** True when the interiors of two polygons overlap (outlines crossing, or one inside the other). */
export function polygonsOverlap(a: Poly, b: Poly): boolean {
  const na = a.length;
  const nb = b.length;
  for (let i = 0; i < na; i++) {
    const p = a[i];
    const q = a[(i + 1) % na];
    for (let j = 0; j < nb; j++) {
      const r = b[j];
      const s = b[(j + 1) % nb];
      // proper crossings only: shared boundary points are allowed (touching is not overlapping)
      const o1 = orient(p.x, p.y, q.x, q.y, r.x, r.y);
      const o2 = orient(p.x, p.y, q.x, q.y, s.x, s.y);
      const o3 = orient(r.x, r.y, s.x, s.y, p.x, p.y);
      const o4 = orient(r.x, r.y, s.x, s.y, q.x, q.y);
      if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
    }
  }
  return pointInPolygon(a[0].x, a[0].y, b) || pointInPolygon(b[0].x, b[0].y, a);
}

/** Ramer–Douglas–Peucker for a CLOSED polygon. */
export function simplifyClosed(p: Poly, tol: number): Poly {
  const n = p.length;
  if (n <= 4 || tol <= 0) return p.slice();
  // Anchor on two far-apart points so the closing edge is treated like any other.
  let far = 0;
  let farD = -1;
  for (let i = 1; i < n; i++) {
    const d = (p[i].x - p[0].x) ** 2 + (p[i].y - p[0].y) ** 2;
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[far] = 1;
  const tol2 = tol * tol;
  const stack: Array<[number, number]> = [
    [0, far],
    [far, n],
  ];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    if (e - s < 2) continue;
    const a = p[s];
    const b = p[e % n];
    let worst = -1;
    let worstD = tol2;
    for (let i = s + 1; i < e; i++) {
      const d = pointSegDist2(p[i].x, p[i].y, a.x, a.y, b.x, b.y);
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0) {
      keep[worst % n] = 1;
      stack.push([s, worst], [worst, e]);
    }
  }
  const out: Poly = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i]);
  return out;
}

/** Re-samples a closed polygon at (about) equal arc-length steps. */
export function resampleClosed(p: Poly, step: number): Poly {
  const n = p.length;
  if (n < 3) return p.slice();
  let total = 0;
  const seg: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    seg.push(l);
    total += l;
  }
  const count = Math.max(8, Math.round(total / step));
  const out: Poly = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < count; k++) {
    const target = (k * total) / count;
    while (i < n - 1 && acc + seg[i] < target) {
      acc += seg[i];
      i++;
    }
    const t = seg[i] > 0 ? (target - acc) / seg[i] : 0;
    const a = p[i];
    const b = p[(i + 1) % n];
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Smooth closed Bézier loops
// ---------------------------------------------------------------------------

/** Inserts points so that no edge of the closed polygon is longer than `maxLen`. */
export function subdivideLong(p: Poly, maxLen: number): Poly {
  const out: Poly = [];
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i];
    const b = p[(i + 1) % n];
    out.push(a);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const k = Math.ceil(len / maxLen);
    for (let j = 1; j < k; j++) out.push({ x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k });
  }
  return out;
}

export interface BezierLoop {
  start: Pt;
  /** [control 1, control 2, end]. The last end equals `start`. */
  segs: Array<[Pt, Pt, Pt]>;
}

/**
 * Passes a smooth closed curve through the points (centripetal Catmull–Rom, converted to cubic
 * Béziers). The centripetal form never loops or overshoots when the points are unevenly spaced,
 * which is exactly what a simplified outline looks like.
 */
export function fitSmoothLoop(points: Poly): BezierLoop {
  const pts: Poly = [];
  for (const q of points) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(q.x - last.x, q.y - last.y) > 1e-9) pts.push(q);
  }
  if (pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= 1e-9) pts.pop();
  const n = pts.length;
  if (n < 3) return { start: pts[0] ?? { x: 0, y: 0 }, segs: [] };
  const segs: BezierLoop["segs"] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const d1 = Math.sqrt(Math.hypot(p1.x - p0.x, p1.y - p0.y));
    const d2 = Math.sqrt(Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const d3 = Math.sqrt(Math.hypot(p3.x - p2.x, p3.y - p2.y));
    const k1 = 3 * d1 * (d1 + d2);
    const k2 = 3 * d3 * (d3 + d2);
    const c1: Pt = {
      x: (d1 * d1 * p2.x - d2 * d2 * p0.x + (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2) * p1.x) / k1,
      y: (d1 * d1 * p2.y - d2 * d2 * p0.y + (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2) * p1.y) / k1,
    };
    const c2: Pt = {
      x: (d3 * d3 * p1.x - d2 * d2 * p3.x + (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2) * p2.x) / k2,
      y: (d3 * d3 * p1.y - d2 * d2 * p3.y + (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2) * p2.y) / k2,
    };
    segs.push([c1, c2, { ...p2 }]);
  }
  return { start: { ...pts[0] }, segs };
}

export function transformLoop(b: BezierLoop, m: Matrix): BezierLoop {
  return { start: applyMatrix(m, b.start), segs: b.segs.map(([c1, c2, e]) => [applyMatrix(m, c1), applyMatrix(m, c2), applyMatrix(m, e)] as [Pt, Pt, Pt]) };
}

/** Turns a Bézier loop into a polygon whose edges stay within `tol` of the curve. */
export function flattenLoop(b: BezierLoop, tol = 0.01): Poly {
  const out: Poly = [{ ...b.start }];
  let cur = b.start;
  for (const [c1, c2, end] of b.segs) {
    const stack: Array<[Pt, Pt, Pt, Pt, number]> = [[cur, c1, c2, end, 0]];
    while (stack.length) {
      const [p0, p1, p2, p3, depth] = stack.pop()!;
      const flat = Math.sqrt(Math.max(pointSegDist2(p1.x, p1.y, p0.x, p0.y, p3.x, p3.y), pointSegDist2(p2.x, p2.y, p0.x, p0.y, p3.x, p3.y)));
      if (flat <= tol || depth >= 14) {
        out.push({ x: p3.x, y: p3.y });
        continue;
      }
      const m01 = mid(p0, p1);
      const m12 = mid(p1, p2);
      const m23 = mid(p2, p3);
      const m012 = mid(m01, m12);
      const m123 = mid(m12, m23);
      const m = mid(m012, m123);
      // push the second half first so the first half is emitted first
      stack.push([m, m123, m23, p3, depth + 1], [p0, m01, m012, m, depth + 1]);
    }
    cur = end;
  }
  out.pop(); // the loop closes on its start
  return out;
}

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Largest distance from any point of `a` to the outline of `b` (one-sided Hausdorff, sampled). */
export function maxDeviation(a: Poly, b: Poly): number {
  let worst = 0;
  const nb = b.length;
  for (const p of a) {
    let best = Infinity;
    for (let j = 0; j < nb; j++) {
      const q = b[j];
      const r = b[(j + 1) % nb];
      const d = pointSegDist2(p.x, p.y, q.x, q.y, r.x, r.y);
      if (d < best) best = d;
    }
    if (best > worst) worst = best;
  }
  return Math.sqrt(worst);
}

export interface FittedOutline {
  loop: BezierLoop;
  /** The loop flattened to a polygon (what measurements and collision tests use). */
  flat: Poly;
  /** Largest distance between the fitted curve and the traced outline, mm. */
  deviation: number;
}

/**
 * Fits a smooth closed curve to a densely traced outline with few nodes, and PROVES the fit: if the
 * curve strays further than `3 × tol` from the trace (a centripetal spline can bulge on long
 * straight runs between short arcs) the chords are subdivided and the fit is repeated.
 */
export function fitOutline(dense: Poly, tol: number): FittedOutline {
  const reference = dense.length > 3000 ? resampleClosed(dense, 0.2) : dense;
  let simplified = simplifyClosed(dense, tol);
  let maxChord = 3;
  let best: FittedOutline | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const loop = fitSmoothLoop(subdivideLong(simplified, maxChord));
    const flat = flattenLoop(loop, 0.01);
    const deviation = Math.max(maxDeviation(flat, reference), maxDeviation(reference, flat));
    if (!best || deviation < best.deviation) best = { loop, flat, deviation };
    if (deviation <= tol * 3) break;
    maxChord = Math.max(0.4, maxChord / 2);
    simplified = simplifyClosed(dense, tol / (attempt + 2));
  }
  return best!;
}
