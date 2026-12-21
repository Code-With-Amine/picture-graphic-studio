/**
 * Two-dimensional nesting of die-cut stickers on a sheet.
 *
 * Every sticker is packed by its real keep-out SILHOUETTE (its cut path pushed out by half the
 * spacing), not by a bounding box, so round and irregular stickers tuck into each other. The sheet
 * is a bit grid; a sticker's silhouette is rasterised CONSERVATIVELY (every cell it touches is set),
 * so two stickers whose bitmaps do not collide cannot overlap and cannot be closer than the spacing.
 * Positions are then proven again with exact polygon geometry (verify.ts / the PDF inspector).
 *
 * Placement is "bottom-left fill" in reading order: each sticker takes the first free spot scanning
 * from the top-left, for every allowed rotation, and keeps the rotation whose bottom edge ends
 * highest. Biggest first. That gives rows that read as organised while filling gaps between shapes.
 */
import { applyMatrix, chain, polysBounds, rotation, transformPoly, translation, type Matrix, type Poly } from "./polygon";

export interface NestDesign {
  id: string;
  /** Keep-out zone(s) in the design's own coordinates, mm. */
  keepout: Poly[];
}

export interface NestArea {
  /** The rectangle (sheet coordinates, mm, y down) in which keep-out zones may lie. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NestOptions {
  /** Grid resolution in mm. Smaller is tighter but slower. */
  cellMm?: number;
  /** Allowed rotations in degrees; the first one is preferred when two are equally good. */
  rotations?: number[];
}

export interface Placement {
  designId: string;
  /** 0-based copy number of this design. */
  instance: number;
  rotationDeg: number;
  /** Maps the design's own coordinates onto the sheet. */
  matrix: Matrix;
}

interface Variant {
  angle: number;
  /** Bitmap size in cells (including the 1-cell safety ring). */
  w: number;
  h: number;
  /** One bit per cell, rows of `wordsPerRow` 32-bit words. */
  rows: Uint32Array;
  wordsPerRow: number;
  /** Shifted copies, built on demand: shifted[s] has (wordsPerRow + 1) words per row. */
  shifted: Array<Uint32Array | undefined>;
  /** Where the bitmap's cell (0,0) sits in the design's rotated coordinates. */
  originX: number;
  originY: number;
}

const DEFAULT_CELL = 0.5;

/** Rasterises polygons (even-odd) into a conservative bitmap: touched cells are set. */
function rasterise(polys: Poly[], angle: number, cell: number): Variant {
  const rot = rotation(angle);
  const rotated = polys.map((p) => transformPoly(p, rot));
  const b = polysBounds(rotated);
  const originX = b.minX - cell;
  const originY = b.minY - cell;
  const w = Math.ceil((b.maxX - b.minX) / cell) + 3;
  const h = Math.ceil((b.maxY - b.minY) / cell) + 3;
  const cells = new Uint8Array(w * h);
  // scanline fill at cell centres
  for (let j = 0; j < h; j++) {
    const y = originY + (j + 0.5) * cell;
    const xs: number[] = [];
    for (const p of rotated) {
      for (let i = 0, n = p.length; i < n; i++) {
        const a = p[i];
        const c = p[(i + 1) % n];
        if (a.y <= y !== c.y <= y) xs.push(a.x + ((y - a.y) / (c.y - a.y)) * (c.x - a.x));
      }
    }
    xs.sort((u, v) => u - v);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - originX) / cell - 0.5));
      const i1 = Math.min(w, Math.ceil((xs[k + 1] - originX) / cell - 0.5));
      for (let i = i0; i < i1; i++) cells[j * w + i] = 1;
    }
  }
  // grow by one cell in every direction so that any cell the polygon touches is covered
  const grown = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!cells[j * w + i]) continue;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= h) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          if (ii >= 0 && ii < w) grown[jj * w + ii] = 1;
        }
      }
    }
  }
  const wordsPerRow = (w + 31) >>> 5;
  const rows = new Uint32Array(wordsPerRow * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (grown[j * w + i]) rows[j * wordsPerRow + (i >>> 5)] |= 1 << (i & 31);
  return { angle, w, h, rows, wordsPerRow, shifted: new Array(32), originX, originY };
}

function shiftedRows(v: Variant, s: number): Uint32Array {
  let out = v.shifted[s];
  if (out) return out;
  const stride = v.wordsPerRow + 1;
  out = new Uint32Array(stride * v.h);
  for (let j = 0; j < v.h; j++) {
    for (let k = 0; k < v.wordsPerRow; k++) {
      const word = v.rows[j * v.wordsPerRow + k];
      if (!word) continue;
      if (s === 0) out[j * stride + k] |= word;
      else {
        out[j * stride + k] |= word << s;
        out[j * stride + k + 1] |= word >>> (32 - s);
      }
    }
  }
  v.shifted[s] = out;
  return out;
}

/** The occupancy grid of one sheet. */
export class SheetGrid {
  readonly cols: number;
  readonly rowsN: number;
  readonly wordsPerRow: number;
  private readonly bits: Uint32Array;

  constructor(
    readonly area: NestArea,
    readonly cell: number,
  ) {
    this.cols = Math.floor(area.w / cell);
    this.rowsN = Math.floor(area.h / cell);
    this.wordsPerRow = ((this.cols + 31) >>> 5) + 1;
    this.bits = new Uint32Array(this.wordsPerRow * this.rowsN);
    // mark the unusable tail of each row (columns beyond the area) as occupied
    for (let j = 0; j < this.rowsN; j++) for (let i = this.cols; i < this.wordsPerRow * 32; i++) this.bits[j * this.wordsPerRow + (i >>> 5)] |= 1 << (i & 31);
  }

  fits(v: Variant, gx: number, gy: number): boolean {
    if (gx < 0 || gy < 0 || gx + v.w > this.cols || gy + v.h > this.rowsN) return false;
    const sh = shiftedRows(v, gx & 31);
    const stride = v.wordsPerRow + 1;
    const base = gx >>> 5;
    for (let j = 0; j < v.h; j++) {
      const g = (gy + j) * this.wordsPerRow + base;
      const s = j * stride;
      for (let k = 0; k < stride; k++) if (sh[s + k] & this.bits[g + k]) return false;
    }
    return true;
  }

  commit(v: Variant, gx: number, gy: number) {
    const sh = shiftedRows(v, gx & 31);
    const stride = v.wordsPerRow + 1;
    const base = gx >>> 5;
    for (let j = 0; j < v.h; j++) {
      const g = (gy + j) * this.wordsPerRow + base;
      const s = j * stride;
      for (let k = 0; k < stride; k++) this.bits[g + k] |= sh[s + k];
    }
  }

  /** First free position in reading order at the given scan step, then slid up/left as far as it goes. */
  find(v: Variant, step: number): { gx: number; gy: number } | null {
    const maxX = this.cols - v.w;
    const maxY = this.rowsN - v.h;
    if (maxX < 0 || maxY < 0) return null;
    for (let gy = 0; gy <= maxY; gy += step) {
      for (let gx = 0; gx <= maxX; gx += step) {
        if (!this.fits(v, gx, gy)) continue;
        let x = gx;
        let y = gy;
        for (let moved = true, guard = 0; moved && guard < 400; guard++) {
          moved = false;
          while (y > 0 && this.fits(v, x, y - 1)) {
            y--;
            moved = true;
          }
          while (x > 0 && this.fits(v, x - 1, y)) {
            x--;
            moved = true;
          }
        }
        return { gx: x, gy: y };
      }
    }
    return null;
  }
}

export interface PreparedDesign {
  id: string;
  variants: Variant[];
  /** Approximate area of the keep-out zone in mm², used to order designs (big first). */
  areaMm2: number;
}

export function prepareDesign(d: NestDesign, o: NestOptions = {}): PreparedDesign {
  const cell = o.cellMm ?? DEFAULT_CELL;
  const angles = o.rotations?.length ? o.rotations : [0];
  const variants = angles.map((a) => rasterise(d.keepout, a, cell));
  let areaMm2 = 0;
  for (const p of d.keepout) {
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      s += a.x * b.y - b.x * a.y;
    }
    areaMm2 += Math.abs(s / 2);
  }
  return { id: d.id, variants, areaMm2 };
}

/** Places one copy of a design on a sheet if there is room. Returns the placement or null. */
export function placeOnSheet(grid: SheetGrid, design: PreparedDesign, instance: number): Placement | null {
  const cell = grid.cell;
  let best: { v: Variant; gx: number; gy: number; score: number } | null = null;
  for (const step of [2, 1]) {
    for (const v of design.variants) {
      const pos = grid.find(v, step);
      if (!pos) continue;
      const score = (pos.gy + v.h) * 1e5 + pos.gx; // lowest bottom edge, then leftmost
      if (!best || score < best.score) best = { v, gx: pos.gx, gy: pos.gy, score };
    }
    if (best) break;
  }
  if (!best) return null;
  grid.commit(best.v, best.gx, best.gy);
  const tx = grid.area.x + best.gx * cell - best.v.originX;
  const ty = grid.area.y + best.gy * cell - best.v.originY;
  return { designId: design.id, instance, rotationDeg: best.v.angle, matrix: chain(rotation(best.v.angle), translation(tx, ty)) };
}

/** Where a design's keep-out zone ends up for a placement (for verification and drawing). */
export function placedPolys(polys: Poly[], p: Pick<Placement, "matrix">): Poly[] {
  return polys.map((q) => transformPoly(q, p.matrix));
}

export { applyMatrix };
