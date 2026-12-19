/**
 * Stage 7 — SVG generation.
 *
 * Output structure (inner markup; the caller wraps it in <svg viewBox="0 0 W H">):
 *
 *   <g id="seams" …>      hairline-hiding layer under the shapes (optional)
 *   <g id="c1-17191e" fill="#17191e" fill-rule="evenodd">   one group per colour, largest first
 *     <path d="M…Z"/>                                       one editable path per shape (holes included)
 *   </g>
 *
 * Neighbouring shapes reuse the very same boundary numbers (one chain, written forwards for one shape
 * and backwards for the other), so there are no gaps or overlaps between them in the file itself.
 * The seam layer then takes care of the thin light line that some renderers draw where two
 * anti-aliased edges meet.
 */
import { rgbToHex } from "./color";
import type { ChainCurve, Seg } from "./curves";
import type { Palette } from "./quantize";
import type { Topology } from "./topology";

export interface NativeMap {
  ax: number;
  bx: number;
  ay: number;
  by: number;
}

export interface SvgOptions {
  map: NativeMap;
  palette: Palette;
  /** Seam-layer stroke width in native px; 0 disables the layer. */
  gapWidth: number;
}

export interface SvgOutput {
  inner: string;
  /** Hex colours that actually appear, largest coverage first. */
  palette: string[];
  shapes: number;
  nodes: number;
  colors: number;
}

function fmt(v: number): string {
  let r = Math.round(v * 100) / 100;
  if (r === 0) r = 0; // normalise -0
  let s = String(r);
  if (s.indexOf("e") >= 0) s = r.toFixed(2);
  // ".5" is shorter than "0.5" and valid in SVG path data
  if (s.charCodeAt(0) === 48 && s.length > 1 && s.charCodeAt(1) === 46) s = s.slice(1);
  else if (s.startsWith("-0.")) s = "-" + s.slice(2);
  return s;
}

class PathWriter {
  s = "";
  private last = "";
  private cx = NaN;
  private cy = NaN;
  private rx = "";
  private ry = "";

  constructor(private readonly m: NativeMap) {}

  private num(v: number) {
    return fmt(v);
  }

  moveTo(x: number, y: number) {
    const X = this.num(x * this.m.ax + this.m.bx);
    const Y = this.num(y * this.m.ay + this.m.by);
    this.s += "M" + X + " " + Y;
    this.last = "L"; // further coordinate pairs would be line-tos
    this.rx = X;
    this.ry = Y;
  }

  private letter(c: string): string {
    if (this.last === c) return " ";
    this.last = c;
    return c;
  }

  lineTo(x: number, y: number) {
    const X = this.num(x * this.m.ax + this.m.bx);
    const Y = this.num(y * this.m.ay + this.m.by);
    if (X === this.rx && Y === this.ry) return; // zero-length
    if (Y === this.ry) this.s += this.letter("H") + X;
    else if (X === this.rx) this.s += this.letter("V") + Y;
    else this.s += this.letter("L") + X + " " + Y;
    this.rx = X;
    this.ry = Y;
  }

  cubicTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number) {
    const m = this.m;
    const X = this.num(x * m.ax + m.bx);
    const Y = this.num(y * m.ay + m.by);
    this.s += this.letter("C") + this.num(x1 * m.ax + m.bx) + " " + this.num(y1 * m.ay + m.by) + " " + this.num(x2 * m.ax + m.bx) + " " + this.num(y2 * m.ay + m.by) + " " + X + " " + Y;
    this.rx = X;
    this.ry = Y;
  }

  arcTo(r: number, large: number, sweep: number, x: number, y: number, ry?: number, rot?: number) {
    const m = this.m;
    const X = this.num(x * m.ax + m.bx);
    const Y = this.num(y * m.ay + m.by);
    // working → native scaling is isotropic to within rounding (a pixel or two over the whole picture)
    const k = (Math.abs(m.ax) + Math.abs(m.ay)) / 2;
    const deg = rot ? this.num((rot * 180) / Math.PI) : "0";
    this.s += this.letter("A") + this.num(r * k) + " " + this.num((ry ?? r) * k) + " " + deg + " " + large + " " + sweep + " " + X + " " + Y;
    this.rx = X;
    this.ry = Y;
  }

  close() {
    this.s += "Z";
    this.last = "Z";
  }
}

/** Writes a chain from its start (or from its end when reversed), continuing the current sub-path. */
function emitChain(w: PathWriter, c: ChainCurve, reversed: boolean, withMove: boolean) {
  const segs = c.segs;
  const n = segs.length;
  if (!reversed) {
    if (withMove) w.moveTo(c.x0, c.y0);
    for (let i = 0; i < n; i++) emitSeg(w, segs[i]);
    return;
  }
  // Reversed: start at the last point and walk back, swapping control points / arc direction.
  const last = n === 0 ? { x: c.x0, y: c.y0 } : segs[n - 1];
  if (withMove) w.moveTo(last.x, last.y);
  for (let i = n - 1; i >= 0; i--) {
    const s = segs[i];
    const px = i === 0 ? c.x0 : segs[i - 1].x;
    const py = i === 0 ? c.y0 : segs[i - 1].y;
    if (s.t === 0) w.lineTo(px, py);
    else if (s.t === 1) w.cubicTo(s.x2, s.y2, s.x1, s.y1, px, py);
    else w.arcTo(s.r, s.large, s.sweep ? 0 : 1, px, py, s.ry, s.rot);
  }
}

function emitSeg(w: PathWriter, s: Seg) {
  if (s.t === 0) w.lineTo(s.x, s.y);
  else if (s.t === 1) w.cubicTo(s.x1, s.y1, s.x2, s.y2, s.x, s.y);
  else w.arcTo(s.r, s.large, s.sweep, s.x, s.y, s.ry, s.rot);
}

export function writeSvg(t: Topology, curves: ChainCurve[], opts: SvgOptions): SvgOutput {
  const { map, palette } = opts;

  // --- shapes -------------------------------------------------------------
  const facePath: string[] = new Array(t.faceCount).fill("");
  const faceWriters: (PathWriter | null)[] = new Array(t.faceCount).fill(null);
  for (let L = 0; L < t.loopCount; L++) {
    const face = t.loopFace[L];
    let w = faceWriters[face];
    if (!w) {
      w = new PathWriter(map);
      faceWriters[face] = w;
    }
    let first = true;
    for (let k = t.loopStart[L]; k < t.loopStart[L + 1]; k++) {
      const hf = t.loopHalves[k];
      emitChain(w, curves[hf >> 1], (hf & 1) === 1, first);
      first = false;
    }
    w.close();
  }

  // group faces by palette colour
  const byLabel: number[][] = Array.from({ length: palette.n }, () => []);
  const coverage = new Float64Array(palette.n);
  let shapes = 0;
  for (let f = 0; f < t.faceCount; f++) {
    const w = faceWriters[f];
    if (!w) continue;
    facePath[f] = w.s;
    const lab = t.faceLabel[f];
    byLabel[lab].push(f);
    coverage[lab] += t.faceArea[f];
    shapes++;
  }
  const order: number[] = [];
  for (let l = 0; l < palette.n; l++) if (byLabel[l].length > 0) order.push(l);
  order.sort((a, b) => coverage[b] - coverage[a]);

  const hexOf = (l: number) => rgbToHex(palette.rgb[l * 3], palette.rgb[l * 3 + 1], palette.rgb[l * 3 + 2]).toLowerCase();

  // --- seams (underlay) ---------------------------------------------------
  let seams = "";
  if (opts.gapWidth > 0) {
    const byPair = new Map<number, PathWriter>();
    const P = palette.n;
    for (let c = 0; c < t.chainCount; c++) {
      const a = t.chainLeft[c];
      const b = t.chainRight[c];
      if (a < 0 || b < 0) continue;
      const la = t.faceLabel[a];
      const lb = t.faceLabel[b];
      if (la === lb) continue;
      const key = la < lb ? la * P + lb : lb * P + la;
      let w = byPair.get(key);
      if (!w) {
        w = new PathWriter(map);
        byPair.set(key, w);
      }
      emitChain(w, curves[c], false, true);
    }
    const parts: string[] = [];
    // deterministic order
    for (const key of [...byPair.keys()].sort((x, y) => x - y)) {
      const la = Math.floor(key / P);
      const lb = key % P;
      const r = (palette.rgb[la * 3] + palette.rgb[lb * 3]) >> 1;
      const g = (palette.rgb[la * 3 + 1] + palette.rgb[lb * 3 + 1]) >> 1;
      const bl = (palette.rgb[la * 3 + 2] + palette.rgb[lb * 3 + 2]) >> 1;
      parts.push(`<path stroke="${rgbToHex(r, g, bl).toLowerCase()}" d="${byPair.get(key)!.s}"/>`);
    }
    if (parts.length) seams = `<g id="seams" fill="none" stroke-width="${fmt(opts.gapWidth)}" stroke-linejoin="round">${parts.join("")}</g>`;
  }

  // --- assemble -----------------------------------------------------------
  const groups: string[] = [];
  order.forEach((l, i) => {
    const hex = hexOf(l);
    const paths = byLabel[l].map((f) => `<path d="${facePath[f]}"/>`).join("");
    groups.push(`<g id="c${i + 1}-${hex.slice(1)}" fill="${hex}" fill-rule="evenodd">${paths}</g>`);
  });

  let nodes = 0;
  for (const c of curves) nodes += c.segs.length;

  return {
    inner: seams + groups.join(""),
    palette: order.map(hexOf).map((h) => h.toUpperCase()),
    shapes,
    nodes,
    colors: order.length,
  };
}
