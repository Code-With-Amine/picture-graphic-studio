/**
 * Geometry for the "Try it in your space" studio.
 *
 * Every placed item is a QUAD: the four corners, in the customer's photo (pixel
 * coordinates), that the artwork's top-left, top-right, bottom-right and
 * bottom-left corners are mapped onto. A plain rectangle is just a special case;
 * dragging a single corner gives a perspective view of a wall, screen or laptop lid.
 *
 * Coordinates are canvas style: x grows right, y grows DOWN, angles in radians
 * are clockwise on screen.
 */

export interface Point {
  x: number;
  y: number;
}

/** [top-left, top-right, bottom-right, bottom-left] of the ARTWORK, placed in the photo. */
export type Quad = [Point, Point, Point, Point];

/** Row-major 3×3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Canvas 2D transform: x' = a·x + c·y + e,  y' = b·x + d·y + f. */
export type Affine = [a: number, b: number, c: number, d: number, e: number, f: number];

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const pt = (x: number, y: number): Point => ({ x, y });
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
export const lerpPoint = (a: Point, b: Point, t: number): Point => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
export const degToRad = (d: number) => (d * Math.PI) / 180;
export const radToDeg = (r: number) => (r * 180) / Math.PI;

export function quadFromRect(x: number, y: number, width: number, height: number): Quad {
  return [pt(x, y), pt(x + width, y), pt(x + width, y + height), pt(x, y + height)];
}

/** A rectangle of `width × height` centred on (cx, cy), turned by `rotation` radians. */
export function quadFromCenter(cx: number, cy: number, width: number, height: number, rotation = 0): Quad {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const corner = (dx: number, dy: number) => pt(cx + dx * cos - dy * sin, cy + dx * sin + dy * cos);
  const hw = width / 2;
  const hh = height / 2;
  return [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)];
}

export function mapQuad(q: Quad, f: (p: Point, index: number) => Point): Quad {
  return [f(q[0], 0), f(q[1], 1), f(q[2], 2), f(q[3], 3)];
}

export function quadCentroid(q: Quad): Point {
  return pt((q[0].x + q[1].x + q[2].x + q[3].x) / 4, (q[0].y + q[1].y + q[2].y + q[3].y) / 4);
}

export const translateQuad = (q: Quad, dx: number, dy: number): Quad => mapQuad(q, (p) => pt(p.x + dx, p.y + dy));

export function rotateQuad(q: Quad, radians: number, about: Point = quadCentroid(q)): Quad {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return mapQuad(q, (p) => {
    const dx = p.x - about.x;
    const dy = p.y - about.y;
    return pt(about.x + dx * cos - dy * sin, about.y + dx * sin + dy * cos);
  });
}

export function scaleQuad(q: Quad, factor: number, about: Point = quadCentroid(q)): Quad {
  return mapQuad(q, (p) => pt(about.x + (p.x - about.x) * factor, about.y + (p.y - about.y) * factor));
}

/** Mean of the top and bottom edge lengths. */
export const quadWidth = (q: Quad) => (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
/** Mean of the left and right edge lengths. */
export const quadHeight = (q: Quad) => (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;

/** Direction of the artwork's "top" edge (average of top and bottom edges), in radians. */
export function quadRotation(q: Quad): number {
  const dx = q[1].x - q[0].x + (q[2].x - q[3].x);
  const dy = q[1].y - q[0].y + (q[2].y - q[3].y);
  return Math.atan2(dy, dx);
}

export function polygonArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export const quadArea = (q: Quad) => polygonArea(q);

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/**
 * True when the corners form a strictly convex quadrilateral that is not mirrored
 * (corners run clockwise on screen). Mirrored or "bow-tie" shapes are rejected so
 * dragging a corner across the opposite side simply stops.
 */
export function isConvexQuad(q: Quad): boolean {
  for (let i = 0; i < 4; i++) {
    if (!(cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]) > 1e-6)) return false;
  }
  return true;
}

/** Convex, not mirrored, and no edge shorter than `minEdge` px. */
export function isUsableQuad(q: Quad, minEdge = 6): boolean {
  if (!isConvexQuad(q)) return false;
  for (let i = 0; i < 4; i++) if (dist(q[i], q[(i + 1) % 4]) < minEdge) return false;
  return true;
}

export function quadBounds(q: Quad): Rect {
  const xs = q.map((p) => p.x);
  const ys = q.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Point-in-convex-quad (any winding). */
export function pointInQuad(p: Point, q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const c = cross(q[i], q[(i + 1) % 4], p);
    if (c === 0) continue;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** Distance from a point to the segment a–b. */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export const unitQuad = (): Quad => [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)];

// ---------------------------------------------------------------------------
// Homography (projective mapping between two quads)
// ---------------------------------------------------------------------------

/** Solves A·x = b for a small dense system with partial pivoting; null when singular. */
function solveLinear(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = col + 1; r < n; r++) {
      const f = m[r][col] / m[col][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r][n];
    for (let c = r + 1; c < n; c++) s -= m[r][c] * x[c];
    x[r] = s / m[r][r];
  }
  return x;
}

/** The projective transform taking each `src` corner to the matching `dst` corner. */
export function solveHomography(src: Quad, dst: Quad): Mat3 | null {
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    a.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    b.push(v);
  }
  const h = solveLinear(a, b);
  return h ? [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1] : null;
}

export function applyHomography(h: Mat3, p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return pt((h[0] * p.x + h[1] * p.y + h[2]) / w, (h[3] * p.x + h[4] * p.y + h[5]) / w);
}

export function invertHomography(h: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, hh, i] = h;
  const A = e * i - f * hh;
  const B = -(d * i - f * g);
  const C = d * hh - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-14) return null;
  const inv = 1 / det;
  return [
    A * inv,
    -(b * i - c * hh) * inv,
    (b * f - c * e) * inv,
    B * inv,
    (a * i - c * g) * inv,
    -(a * f - c * d) * inv,
    C * inv,
    -(a * hh - b * g) * inv,
    (a * e - b * d) * inv,
  ];
}

/** Maps a point of the unit square (artwork space, 0..1) into the photo through the quad. */
export function unitToQuad(q: Quad): ((p: Point) => Point) | null {
  const h = solveHomography(unitQuad(), q);
  return h ? (p) => applyHomography(h, p) : null;
}

/** Affine transform taking three source points to three destination points (canvas `transform` order). */
export function affineFromTriangles(src: [Point, Point, Point], dst: [Point, Point, Point]): Affine | null {
  const [{ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x2, y: y2 }] = src;
  const d = x0 * (y1 - y2) + x1 * (y2 - y0) + x2 * (y0 - y1);
  if (Math.abs(d) < 1e-12) return null;
  const solve = (v0: number, v1: number, v2: number): [number, number, number] => [
    (v0 * (y1 - y2) + v1 * (y2 - y0) + v2 * (y0 - y1)) / d,
    (v0 * (x2 - x1) + v1 * (x0 - x2) + v2 * (x1 - x0)) / d,
    (v0 * (x1 * y2 - x2 * y1) + v1 * (x2 * y0 - x0 * y2) + v2 * (x0 * y1 - x1 * y0)) / d,
  ];
  const [a, c, e] = solve(dst[0].x, dst[1].x, dst[2].x);
  const [b, dd, f] = solve(dst[0].y, dst[1].y, dst[2].y);
  return [a, b, c, dd, e, f];
}

// ---------------------------------------------------------------------------
// Higher level helpers used by the editor
// ---------------------------------------------------------------------------

/** Resets perspective: the plain rectangle with the same centre, size and rotation. */
export function rectifyQuad(q: Quad): Quad {
  const c = quadCentroid(q);
  return quadFromCenter(c.x, c.y, quadWidth(q), quadHeight(q), quadRotation(q));
}

/** Uniformly resizes so the average width becomes `width` px, around the centre. */
export function setQuadWidth(q: Quad, width: number): Quad {
  const current = quadWidth(q);
  return current < 1e-6 ? q : scaleQuad(q, width / current);
}

/** Sets the rotation to `radians`, around the centre. */
export function setQuadRotation(q: Quad, radians: number): Quad {
  return rotateQuad(q, radians - quadRotation(q));
}

/**
 * Moves one corner to `to`. Returns the original quad when the result would be
 * degenerate (crossed, mirrored, or a sliver) so a handle can never "break" an item.
 */
export function moveCorner(q: Quad, index: number, to: Point, minEdge = 8): Quad {
  const next = q.map((p, i) => (i === index ? to : p)) as Quad;
  return isUsableQuad(next, minEdge) ? next : q;
}

/** Keeps the quad's centre inside `bounds` (with a margin) so an item is never lost off-photo. */
export function keepQuadReachable(q: Quad, bounds: { width: number; height: number }): Quad {
  const c = quadCentroid(q);
  const dx = clamp(c.x, 0, bounds.width) - c.x;
  const dy = clamp(c.y, 0, bounds.height) - c.y;
  return dx === 0 && dy === 0 ? q : translateQuad(q, dx, dy);
}

/** Quad corners as a flat [x0,y0,x1,y1,...] list (Konva `points`). */
export const flattenQuad = (q: Quad): number[] => q.flatMap((p) => [p.x, p.y]);

export function quadsAlmostEqual(a: Quad, b: Quad, eps = 1e-6): boolean {
  return a.every((p, i) => Math.abs(p.x - b[i].x) < eps && Math.abs(p.y - b[i].y) < eps);
}
