/**
 * Marching squares with linear interpolation: turns a scalar field and a level into closed loops.
 * Run on a distance field, the loops are outlines offset by exactly that level, with sub-pixel
 * accuracy. Loops are stitched through shared cell edges, so they are always closed.
 */
import { pointInPolygon, signedArea, type Poly } from "./polygon";

/**
 * Closed loops of the region where `field < level`, in grid coordinates (pixel centres at integers).
 * The grid's outermost ring must lie outside the region, or loops running off the grid are dropped.
 */
export function marchingSquares(field: Float32Array, w: number, h: number, level: number): Poly[] {
  // segments: endpoints as (x1,y1,key1,x2,y2,key2)
  const sx1: number[] = [];
  const sy1: number[] = [];
  const sx2: number[] = [];
  const sy2: number[] = [];
  const k1: number[] = [];
  const k2: number[] = [];

  const H = (x: number, y: number) => (y * w + x) * 2; // edge from (x,y) to (x+1,y)
  const V = (x: number, y: number) => (y * w + x) * 2 + 1; // edge from (x,y) to (x,y+1)

  // crossing point on the edge between two grid nodes
  const cross = (ax: number, ay: number, av: number, bx: number, by: number, bv: number): [number, number] => {
    const d = bv - av;
    const t = d === 0 ? 0.5 : (level - av) / d;
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  };

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const va = field[y * w + x];
      const vb = field[y * w + x + 1];
      const vc = field[(y + 1) * w + x + 1];
      const vd = field[(y + 1) * w + x];
      const code = (va < level ? 1 : 0) | (vb < level ? 2 : 0) | (vc < level ? 4 : 0) | (vd < level ? 8 : 0);
      if (code === 0 || code === 15) continue;

      // edges: T (a-b), R (b-c), B (d-c), L (a-d)
      const T = () => cross(x, y, va, x + 1, y, vb);
      const R = () => cross(x + 1, y, vb, x + 1, y + 1, vc);
      const B = () => cross(x, y + 1, vd, x + 1, y + 1, vc);
      const L = () => cross(x, y, va, x, y + 1, vd);
      const kT = H(x, y);
      const kR = V(x + 1, y);
      const kB = H(x, y + 1);
      const kL = V(x, y);

      const add = (p: [number, number], kp: number, q: [number, number], kq: number) => {
        sx1.push(p[0]);
        sy1.push(p[1]);
        k1.push(kp);
        sx2.push(q[0]);
        sy2.push(q[1]);
        k2.push(kq);
      };

      switch (code) {
        case 1:
        case 14:
          add(L(), kL, T(), kT);
          break;
        case 2:
        case 13:
          add(T(), kT, R(), kR);
          break;
        case 3:
        case 12:
          add(L(), kL, R(), kR);
          break;
        case 4:
        case 11:
          add(R(), kR, B(), kB);
          break;
        case 6:
        case 9:
          add(T(), kT, B(), kB);
          break;
        case 7:
        case 8:
          add(L(), kL, B(), kB);
          break;
        case 5: {
          const centre = (va + vb + vc + vd) / 4 < level;
          if (centre) {
            add(T(), kT, R(), kR);
            add(L(), kL, B(), kB);
          } else {
            add(L(), kL, T(), kT);
            add(R(), kR, B(), kB);
          }
          break;
        }
        case 10: {
          const centre = (va + vb + vc + vd) / 4 < level;
          if (centre) {
            add(L(), kL, T(), kT);
            add(R(), kR, B(), kB);
          } else {
            add(T(), kT, R(), kR);
            add(L(), kL, B(), kB);
          }
          break;
        }
      }
    }
  }

  // Every crossing edge is shared by exactly two segments; walk them into loops.
  const n = k1.length;
  const at = new Map<number, number>(); // edge key -> first segment
  const at2 = new Map<number, number>(); // edge key -> second segment
  for (let i = 0; i < n; i++) {
    for (const key of [k1[i], k2[i]]) {
      if (!at.has(key)) at.set(key, i);
      else at2.set(key, i);
    }
  }
  const used = new Uint8Array(n);
  const loops: Poly[] = [];
  for (let s = 0; s < n; s++) {
    if (used[s]) continue;
    const pts: Poly = [];
    let seg = s;
    let enter = k1[s]; // the edge through which we enter this segment
    let guard = 0;
    for (;;) {
      used[seg] = 1;
      const forward = k1[seg] === enter;
      pts.push(forward ? { x: sx1[seg], y: sy1[seg] } : { x: sx2[seg], y: sy2[seg] });
      const exit = forward ? k2[seg] : k1[seg];
      const a = at.get(exit);
      const b = at2.get(exit);
      const next = a !== undefined && a !== seg ? a : b;
      if (next === undefined || used[next] || ++guard > n + 2) break;
      seg = next;
      enter = exit;
    }
    if (pts.length >= 3) loops.push(pts);
  }
  return loops;
}

export interface ClassifiedLoops {
  /** Outer boundaries (depth 0, 2, …): counter-clockwise on a y-down grid after normalisation. */
  outer: Poly[];
  /** Boundaries of holes (depth 1, 3, …). */
  holes: Poly[];
}

/** Splits loops into outer boundaries and holes by how deeply they are nested. */
export function classifyLoops(loops: Poly[], minArea = 0): ClassifiedLoops {
  const items = loops.map((p) => ({ p, a: Math.abs(signedArea(p)) })).filter((l) => l.a >= minArea);
  items.sort((u, v) => v.a - u.a);
  const outer: Poly[] = [];
  const holes: Poly[] = [];
  for (let i = 0; i < items.length; i++) {
    let depth = 0;
    const probe = items[i].p[0];
    for (let j = 0; j < i; j++) if (pointInPolygon(probe.x, probe.y, items[j].p)) depth++;
    (depth % 2 === 0 ? outer : holes).push(items[i].p);
  }
  return { outer, holes };
}
