/**
 * An independent reader for the PDFs this app produces. It parses the file bytes — cross-reference
 * table, page tree, Flate streams, content-stream operators — and reports what is REALLY on each
 * page, in millimetres: page sizes, image placements, filled shapes, stroked paths with their colour
 * space and layer. Nothing here shares code with the writer, so a mistake in the writer cannot hide
 * itself from the checks that are built on this report.
 *
 * It understands classic cross-reference tables, direct and indirect dictionaries, FlateDecode and
 * DCTDecode streams. Files that use anything else are reported as "unreadable" instead of guessed at.
 */
import { inflate } from "../deflate";
import type { Matrix, Poly, Pt } from "../polygon";
import { PT_PER_MM } from "../units";

// ---------------------------------------------------------------------------
// Object model and lexer
// ---------------------------------------------------------------------------

type Name = { t: "name"; v: string };
type Str = { t: "str"; v: string };
type Ref = { t: "ref"; v: number };
type Op = { t: "op"; v: string };
export type Dict = { t: "dict"; v: Record<string, V> };
type Stream = { t: "stream"; dict: Record<string, V>; data: Uint8Array };
type V = null | boolean | number | Name | Str | Ref | Op | V[] | Dict | Stream;

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set("()<>[]{}/%".split("").map((c) => c.charCodeAt(0)));

class Lexer {
  constructor(
    readonly b: Uint8Array,
    public pos = 0,
  ) {}

  skip() {
    for (;;) {
      while (this.pos < this.b.length && WS.has(this.b[this.pos])) this.pos++;
      if (this.b[this.pos] === 0x25) while (this.pos < this.b.length && this.b[this.pos] !== 10 && this.b[this.pos] !== 13) this.pos++;
      else return;
    }
  }

  eof() {
    this.skip();
    return this.pos >= this.b.length;
  }

  private word(): string {
    const s = this.pos;
    while (this.pos < this.b.length && !WS.has(this.b[this.pos]) && !DELIM.has(this.b[this.pos])) this.pos++;
    return String.fromCharCode(...this.b.subarray(s, this.pos));
  }

  /** Parses one value; bare keywords come back as operators (content streams) . */
  value(allowRefs = true): V {
    this.skip();
    const c = this.b[this.pos];
    if (c === 0x2f) {
      this.pos++;
      const w = this.word().replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      return { t: "name", v: w };
    }
    if (c === 0x28) return this.literal();
    if (c === 0x3c && this.b[this.pos + 1] === 0x3c) return this.dict();
    if (c === 0x3c) {
      this.pos++;
      let hex = "";
      while (this.pos < this.b.length && this.b[this.pos] !== 0x3e) hex += String.fromCharCode(this.b[this.pos++]);
      this.pos++;
      hex = hex.replace(/\s/g, "");
      if (hex.length % 2) hex += "0";
      let s = "";
      for (let i = 0; i < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      return { t: "str", v: s };
    }
    if (c === 0x5b) {
      this.pos++;
      const arr: V[] = [];
      for (;;) {
        this.skip();
        if (this.b[this.pos] === 0x5d) {
          this.pos++;
          return arr;
        }
        if (this.pos >= this.b.length) throw new Error("Unterminated array");
        arr.push(this.value(allowRefs));
      }
    }
    if (c === 0x5d || c === 0x3e) throw new Error(`Unexpected "${String.fromCharCode(c)}" at ${this.pos}`);
    const w = this.word();
    if (w === "") throw new Error(`Unexpected byte ${c} at ${this.pos}`);
    if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      const n = Number(w);
      if (allowRefs && /^\d+$/.test(w)) {
        const save = this.pos;
        this.skip();
        const g = this.word();
        if (/^\d+$/.test(g)) {
          this.skip();
          if (this.b[this.pos] === 0x52 && (this.pos + 1 >= this.b.length || WS.has(this.b[this.pos + 1]) || DELIM.has(this.b[this.pos + 1]))) {
            this.pos++;
            return { t: "ref", v: n };
          }
        }
        this.pos = save;
      }
      return n;
    }
    if (w === "true") return true;
    if (w === "false") return false;
    if (w === "null") return null;
    return { t: "op", v: w };
  }

  private literal(): Str {
    this.pos++;
    let depth = 1;
    let s = "";
    while (this.pos < this.b.length && depth > 0) {
      const c = this.b[this.pos++];
      if (c === 0x5c) {
        const n = this.b[this.pos++];
        const map: Record<number, string> = { 0x6e: "\n", 0x72: "\r", 0x74: "\t", 0x62: "\b", 0x66: "\f", 0x28: "(", 0x29: ")", 0x5c: "\\" };
        if (map[n] !== undefined) s += map[n];
        else if (n >= 0x30 && n <= 0x37) {
          let o = n - 0x30;
          for (let i = 0; i < 2 && this.b[this.pos] >= 0x30 && this.b[this.pos] <= 0x37; i++) o = o * 8 + (this.b[this.pos++] - 0x30);
          s += String.fromCharCode(o & 255);
        }
      } else if (c === 0x28) {
        depth++;
        s += "(";
      } else if (c === 0x29) {
        depth--;
        if (depth > 0) s += ")";
      } else s += String.fromCharCode(c);
    }
    return { t: "str", v: s };
  }

  private dict(): Dict {
    this.pos += 2;
    const v: Record<string, V> = {};
    for (;;) {
      this.skip();
      if (this.b[this.pos] === 0x3e && this.b[this.pos + 1] === 0x3e) {
        this.pos += 2;
        return { t: "dict", v };
      }
      if (this.pos >= this.b.length) throw new Error("Unterminated dictionary");
      const k = this.value();
      if (!k || (k as Name).t !== "name") throw new Error(`Dictionary key expected at ${this.pos}`);
      v[(k as Name).v] = this.value();
    }
  }
}

// ---------------------------------------------------------------------------
// Document access
// ---------------------------------------------------------------------------

const isName = (v: V, n?: string): v is Name => !!v && typeof v === "object" && !Array.isArray(v) && (v as Name).t === "name" && (n === undefined || (v as Name).v === n);
const isRef = (v: V): v is Ref => !!v && typeof v === "object" && !Array.isArray(v) && (v as Ref).t === "ref";
const isDict = (v: V): v is Dict => !!v && typeof v === "object" && !Array.isArray(v) && (v as Dict).t === "dict";
const isStream = (v: V): v is Stream => !!v && typeof v === "object" && !Array.isArray(v) && (v as Stream).t === "stream";
const isStr = (v: V): v is Str => !!v && typeof v === "object" && !Array.isArray(v) && (v as Str).t === "str";

class Doc {
  private offsets = new Map<number, number>();
  private cache = new Map<number, V>();
  trailer: Record<string, V> = {};

  constructor(readonly bytes: Uint8Array) {
    this.readXref();
  }

  private readXref() {
    const tail = new TextDecoder("latin1").decode(this.bytes.subarray(Math.max(0, this.bytes.length - 1024)));
    const m = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail);
    if (!m) throw new Error("No startxref / %%EOF at the end of the file.");
    let pos = Number(m[1]);
    const seen = new Set<number>();
    while (pos >= 0 && !seen.has(pos)) {
      seen.add(pos);
      const lx = new Lexer(this.bytes, pos);
      lx.skip();
      const kw = lx.value();
      if (!(kw && (kw as Op).t === "op" && (kw as Op).v === "xref")) throw new Error("The cross-reference table is missing or is a compressed xref stream (unsupported).");
      for (;;) {
        lx.skip();
        const first = lx.value(false);
        if (typeof first !== "number") break; // reached "trailer"
        const count = lx.value(false) as number;
        for (let i = 0; i < count; i++) {
          const off = lx.value(false) as number;
          const gen = lx.value(false) as number;
          const flag = lx.value(false) as Op;
          if (flag.v === "n" && !this.offsets.has(first + i)) this.offsets.set(first + i, off);
          void gen;
        }
      }
      const tr = lx.value();
      if (!isDict(tr)) throw new Error("Malformed trailer.");
      if (!Object.keys(this.trailer).length) this.trailer = tr.v;
      const prev = tr.v.Prev;
      pos = typeof prev === "number" ? prev : -1;
    }
  }

  object(n: number): V {
    if (this.cache.has(n)) return this.cache.get(n)!;
    const off = this.offsets.get(n);
    if (off === undefined) return null;
    const lx = new Lexer(this.bytes, off);
    const head = `${lx.value(false)} ${lx.value(false)} ${(lx.value(false) as Op).v}`;
    if (head !== `${n} 0 obj`) throw new Error(`Cross-reference points at "${head}" instead of "${n} 0 obj".`);
    let v = lx.value();
    lx.skip();
    if (isDict(v) && this.bytes[lx.pos] === 0x73 && String.fromCharCode(...this.bytes.subarray(lx.pos, lx.pos + 6)) === "stream") {
      lx.pos += 6;
      if (this.bytes[lx.pos] === 13) lx.pos++;
      if (this.bytes[lx.pos] === 10) lx.pos++;
      const len = this.num(v.v.Length);
      if (len === null) throw new Error(`Stream ${n} has no usable /Length.`);
      const data = this.bytes.subarray(lx.pos, lx.pos + len);
      lx.pos += len;
      lx.skip();
      const end = String.fromCharCode(...this.bytes.subarray(lx.pos, lx.pos + 9));
      if (end !== "endstream") throw new Error(`Stream ${n} does not end where /Length says it does.`);
      v = { t: "stream", dict: v.v, data };
    }
    this.cache.set(n, v);
    return v;
  }

  get(v: V): V {
    let cur = v;
    for (let i = 0; i < 20 && isRef(cur); i++) cur = this.object(cur.v);
    return cur;
  }

  dict(v: V): Record<string, V> | null {
    const d = this.get(v);
    return isDict(d) ? d.v : isStream(d) ? d.dict : null;
  }

  num(v: V): number | null {
    const x = this.get(v);
    return typeof x === "number" ? x : null;
  }

  arr(v: V): V[] | null {
    const x = this.get(v);
    return Array.isArray(x) ? x : null;
  }

  name(v: V): string | null {
    const x = this.get(v);
    return isName(x) ? x.v : null;
  }

  str(v: V): string | null {
    const x = this.get(v);
    return isStr(x) ? x.v : null;
  }

  async streamData(v: V): Promise<{ data: Uint8Array; filters: string[] } | null> {
    const s = this.get(v);
    if (!isStream(s)) return null;
    const f = this.get(s.dict.Filter ?? null);
    const filters = Array.isArray(f) ? f.map((x) => this.name(x) ?? "?") : f ? [this.name(f) ?? "?"] : [];
    let data = s.data;
    for (const fl of filters) {
      if (fl === "FlateDecode") data = await inflate(data);
      else return { data, filters };
    }
    return { data, filters };
  }
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

export interface PdfImagePlacement {
  name: string;
  widthPx: number;
  heightPx: number;
  hasSoftMask: boolean;
  colorSpace: string;
  filter: string | null;
  /** The picture's four corners on the page in mm (y down): top-left, top-right, bottom-right, bottom-left. */
  corners: [Pt, Pt, Pt, Pt];
  widthMm: number;
  heightMm: number;
  /** Direction of the picture's top edge, degrees (y-down page, clockwise positive). */
  rotationDeg: number;
  /** Maps the picture's own mm coordinates (origin top-left, y down) onto the page. */
  matrix: Matrix;
  dpi: number;
  layer: string | null;
}

export interface PdfPath {
  /** Flattened outline in mm (y down), one polygon per sub-path. */
  polys: Poly[];
  closed: boolean;
  layer: string | null;
  colorSpace: string | null;
  /** Name of the Separation colour if the paint colour is a spot. */
  spot: string | null;
  /** The RGB fill/stroke colour when it is a plain RGB space. */
  rgb: [number, number, number] | null;
  lineWidthPt: number;
  overprint: boolean;
}

export interface PdfPageReport {
  index: number;
  widthMm: number;
  heightMm: number;
  trimBoxMm: { x: number; y: number; w: number; h: number } | null;
  bleedBoxMm: { x: number; y: number; w: number; h: number } | null;
  images: PdfImagePlacement[];
  strokes: PdfPath[];
  fills: PdfPath[];
  text: Array<{ layer: string | null; text: string }>;
  /** Names of ExtGState parameters other than overprint (CA, ca, SMask, BM…): any here means effects. */
  effects: string[];
  unsupportedOperators: string[];
}

export interface PdfReport {
  readable: boolean;
  error?: string;
  version: string;
  title: string | null;
  producer: string | null;
  creationDate: string | null;
  printScaling: string | null;
  layers: string[];
  /** Layers the file marks as not printing. */
  nonPrintingLayers: string[];
  spotColors: string[];
  pages: PdfPageReport[];
  bytes: number;
}

const emptyReport = (bytes: number, error: string): PdfReport => ({ readable: false, error, version: "", title: null, producer: null, creationDate: null, printScaling: null, layers: [], nonPrintingLayers: [], spotColors: [], pages: [], bytes });

const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
/** Apply `a` first and then `b` (PDF's `cm` concatenates as new × current). */
const cat = (a: Matrix, b: Matrix) => mul(a, b);
const apply = (m: Matrix, x: number, y: number): Pt => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });

/** Drops repeated points, and a last point that only repeats the first (a path closed by drawing back to its start). */
function dedupe(poly: Pt[], tol = 0.002): Pt[] {
  const out: Pt[] = [];
  for (const p of poly) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > tol) out.push(p);
  }
  while (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= tol) out.pop();
  return out;
}

function flattenCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, out: Pt[], tol: number) {
  const stack: Array<[Pt, Pt, Pt, Pt, number]> = [[p0, p1, p2, p3, 0]];
  const dist = (p: Pt, a: Pt, b: Pt) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
  };
  while (stack.length) {
    const [a, b, c, d, depth] = stack.pop()!;
    if (Math.max(dist(b, a, d), dist(c, a, d)) <= tol || depth > 14) {
      out.push(d);
      continue;
    }
    const mid = (p: Pt, q: Pt): Pt => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const ab = mid(a, b);
    const bc = mid(b, c);
    const cd = mid(c, d);
    const abc = mid(ab, bc);
    const bcd = mid(bc, cd);
    const m = mid(abc, bcd);
    stack.push([m, bcd, cd, d, depth + 1], [a, ab, abc, m, depth + 1]);
  }
}

interface GState {
  ctm: Matrix;
  fillCS: string | null;
  strokeCS: string | null;
  fillVal: number[];
  strokeVal: number[];
  lineWidth: number;
  overprint: boolean;
}

async function readPage(doc: Doc, page: Record<string, V>, index: number, inherited: { resources: V; mediaBox: V }, ocgNames: Map<number, string>): Promise<PdfPageReport> {
  const box = (v: V) => {
    const a = doc.arr(v);
    if (!a || a.length !== 4) return null;
    const n = a.map((x) => doc.num(x) ?? NaN);
    return n.some(Number.isNaN) ? null : (n as [number, number, number, number]);
  };
  const mb = box(page.MediaBox ?? inherited.mediaBox);
  if (!mb) throw new Error(`Page ${index + 1} has no MediaBox.`);
  const Hpt = mb[3] - mb[1];
  const toMm = (p: Pt): Pt => ({ x: (p.x - mb[0]) / PT_PER_MM, y: (Hpt - (p.y - mb[1])) / PT_PER_MM });
  const mmBox = (b: [number, number, number, number] | null) => (b ? { x: (b[0] - mb[0]) / PT_PER_MM, y: (mb[3] - b[3]) / PT_PER_MM, w: (b[2] - b[0]) / PT_PER_MM, h: (b[3] - b[1]) / PT_PER_MM } : null);

  const res = doc.dict(page.Resources ?? inherited.resources) ?? {};
  const xobjects = doc.dict(res.XObject ?? null) ?? {};
  const colorSpaces = doc.dict(res.ColorSpace ?? null) ?? {};
  const properties = doc.dict(res.Properties ?? null) ?? {};
  const extg = doc.dict(res.ExtGState ?? null) ?? {};

  const report: PdfPageReport = {
    index,
    widthMm: (mb[2] - mb[0]) / PT_PER_MM,
    heightMm: Hpt / PT_PER_MM,
    trimBoxMm: mmBox(box(page.TrimBox ?? null)),
    bleedBoxMm: mmBox(box(page.BleedBox ?? null)),
    images: [],
    strokes: [],
    fills: [],
    text: [],
    effects: [],
    unsupportedOperators: [],
  };

  // which colour spaces are Separation, and under which name
  const csInfo = (name: string | null): { kind: string; spot: string | null } => {
    if (!name) return { kind: "DeviceGray", spot: null };
    if (["DeviceGray", "DeviceRGB", "DeviceCMYK", "Pattern"].includes(name)) return { kind: name, spot: null };
    const arr = doc.arr(colorSpaces[name] ?? null);
    const head = arr ? doc.name(arr[0]) : null;
    if (head === "Separation") return { kind: "Separation", spot: doc.name(arr![1]) };
    return { kind: head ?? name, spot: null };
  };

  // contents
  const contents = doc.get(page.Contents ?? null);
  const parts = Array.isArray(contents) ? contents : contents ? [contents] : [];
  let data = new Uint8Array(0);
  for (const c of parts) {
    const s = await doc.streamData(c);
    if (!s) continue;
    if (s.filters.some((f) => f !== "FlateDecode")) throw new Error(`Page ${index + 1}: unsupported content filter ${s.filters.join(",")}.`);
    const merged = new Uint8Array(data.length + s.data.length + 1);
    merged.set(data, 0);
    merged.set(s.data, data.length);
    merged[merged.length - 1] = 10;
    data = merged;
  }

  const lx = new Lexer(data);
  let gs: GState = { ctm: [1, 0, 0, 1, 0, 0], fillCS: "DeviceGray", strokeCS: "DeviceGray", fillVal: [0], strokeVal: [0], lineWidth: 1, overprint: false };
  const stack: GState[] = [];
  const layers: Array<string | null> = [];
  const layer = () => {
    for (let i = layers.length - 1; i >= 0; i--) if (layers[i]) return layers[i];
    return null;
  };
  let subpaths: Pt[][] = [];
  let cur: Pt[] | null = null;
  let closedAny = false;
  let startPt: Pt | null = null;
  let operands: V[] = [];
  const unsupported = new Set<string>();

  const makePath = (stroke: boolean): PdfPath => {
    const cs = csInfo(stroke ? gs.strokeCS : gs.fillCS);
    const val = stroke ? gs.strokeVal : gs.fillVal;
    const polys = subpaths.map((sp) => dedupe(sp.map(toMm)));
    const scale = Math.hypot(gs.ctm[0], gs.ctm[1]);
    return {
      polys,
      closed: closedAny,
      layer: layer(),
      colorSpace: stroke ? gs.strokeCS : gs.fillCS,
      spot: cs.spot,
      rgb: cs.kind === "DeviceRGB" || cs.kind === "CalRGB" ? ([val[0] ?? 0, val[1] ?? 0, val[2] ?? 0] as [number, number, number]) : cs.kind === "DeviceGray" && val.length === 1 ? ([val[0], val[0], val[0]] as [number, number, number]) : null,
      lineWidthPt: gs.lineWidth * scale,
      overprint: gs.overprint,
    };
  };
  const endPath = () => {
    subpaths = [];
    cur = null;
    closedAny = false;
    startPt = null;
  };
  const num = (i: number) => (typeof operands[i] === "number" ? (operands[i] as number) : NaN);

  while (!lx.eof()) {
    const v = lx.value(false);
    if (!(v && typeof v === "object" && !Array.isArray(v) && (v as Op).t === "op")) {
      operands.push(v);
      continue;
    }
    const op = (v as Op).v;
    switch (op) {
      case "q":
        stack.push({ ...gs, fillVal: gs.fillVal.slice(), strokeVal: gs.strokeVal.slice() });
        break;
      case "Q":
        if (stack.length) gs = stack.pop()!;
        break;
      case "cm":
        gs.ctm = cat([num(0), num(1), num(2), num(3), num(4), num(5)], gs.ctm);
        break;
      case "w":
        gs.lineWidth = num(0);
        break;
      case "gs": {
        const name = (operands[0] as Name).v;
        const d = doc.dict(extg[name] ?? null) ?? {};
        for (const k of Object.keys(d)) {
          if (k === "OP" || k === "op") gs.overprint = doc.get(d[k]) === true || gs.overprint;
          else if (k !== "Type" && k !== "OPM") report.effects.push(`${k} in ${name}`);
        }
        break;
      }
      case "cs":
      case "CS": {
        const name = (operands[0] as Name).v;
        if (op === "cs") {
          gs.fillCS = name;
          gs.fillVal = [0];
        } else {
          gs.strokeCS = name;
          gs.strokeVal = [0];
        }
        break;
      }
      case "sc":
      case "scn":
      case "SC":
      case "SCN": {
        const vals = operands.filter((o) => typeof o === "number") as number[];
        if (op === "sc" || op === "scn") gs.fillVal = vals;
        else gs.strokeVal = vals;
        break;
      }
      case "g":
        gs.fillCS = "DeviceGray";
        gs.fillVal = [num(0)];
        break;
      case "G":
        gs.strokeCS = "DeviceGray";
        gs.strokeVal = [num(0)];
        break;
      case "rg":
        gs.fillCS = "DeviceRGB";
        gs.fillVal = [num(0), num(1), num(2)];
        break;
      case "RG":
        gs.strokeCS = "DeviceRGB";
        gs.strokeVal = [num(0), num(1), num(2)];
        break;
      case "k":
        gs.fillCS = "DeviceCMYK";
        gs.fillVal = [num(0), num(1), num(2), num(3)];
        break;
      case "K":
        gs.strokeCS = "DeviceCMYK";
        gs.strokeVal = [num(0), num(1), num(2), num(3)];
        break;
      case "m": {
        cur = [apply(gs.ctm, num(0), num(1))];
        startPt = cur[0];
        subpaths.push(cur);
        break;
      }
      case "l":
        if (cur) cur.push(apply(gs.ctm, num(0), num(1)));
        break;
      case "c":
        if (cur) flattenCubic(cur[cur.length - 1], apply(gs.ctm, num(0), num(1)), apply(gs.ctm, num(2), num(3)), apply(gs.ctm, num(4), num(5)), cur, 0.003 * PT_PER_MM);
        break;
      case "re": {
        const [x, y, w, h] = [num(0), num(1), num(2), num(3)];
        const r = [apply(gs.ctm, x, y), apply(gs.ctm, x + w, y), apply(gs.ctm, x + w, y + h), apply(gs.ctm, x, y + h)];
        subpaths.push(r);
        cur = r;
        startPt = r[0];
        closedAny = true;
        break;
      }
      case "h":
        closedAny = true;
        if (cur && startPt) cur = null;
        break;
      case "S":
      case "s":
        if (op === "s") closedAny = true;
        report.strokes.push(makePath(true));
        endPath();
        break;
      case "f":
      case "F":
      case "f*":
        report.fills.push(makePath(false));
        endPath();
        break;
      case "B":
      case "B*":
      case "b":
      case "b*":
        report.fills.push(makePath(false));
        report.strokes.push(makePath(true));
        endPath();
        break;
      case "n":
      case "W":
      case "W*":
        if (op === "n") endPath();
        break;
      case "BDC": {
        const tag = operands[0] as Name;
        const prop = operands[1];
        let name: string | null = null;
        if (tag.v === "OC") {
          if (isName(prop as V)) {
            const ref = properties[(prop as Name).v];
            name = isRef(ref ?? null) ? (ocgNames.get((ref as Ref).v) ?? null) : null;
          }
        }
        layers.push(name);
        break;
      }
      case "BMC":
        layers.push(null);
        break;
      case "EMC":
        layers.pop();
        break;
      case "Do": {
        const name = (operands[0] as Name).v;
        const xo = xobjects[name];
        const obj = doc.get(xo ?? null);
        if (isStream(obj) && doc.name(obj.dict.Subtype ?? null) === "Image") {
          const w = doc.num(obj.dict.Width ?? null) ?? 0;
          const h = doc.num(obj.dict.Height ?? null) ?? 0;
          const m = gs.ctm;
          const c: [Pt, Pt, Pt, Pt] = [toMm(apply(m, 0, 1)), toMm(apply(m, 1, 1)), toMm(apply(m, 1, 0)), toMm(apply(m, 0, 0))];
          const wMm = Math.hypot(m[0], m[1]) / PT_PER_MM;
          const hMm = Math.hypot(m[2], m[3]) / PT_PER_MM;
          const cs = doc.get(obj.dict.ColorSpace ?? null);
          const csName = Array.isArray(cs) ? (doc.name(cs[0]) ?? "?") : isName(cs) ? cs.v : "?";
          const f = doc.get(obj.dict.Filter ?? null);
          // image-local mm (origin top-left, y down) → page mm: pixel-space unit square is v-up, so flip v
          const local: Matrix = [wMm, 0, 0, hMm, 0, 0];
          void local;
          const tl = c[0];
          const tr = c[1];
          const bl = c[3];
          const matrix: Matrix = [(tr.x - tl.x) / wMm, (tr.y - tl.y) / wMm, (bl.x - tl.x) / hMm, (bl.y - tl.y) / hMm, tl.x, tl.y];
          report.images.push({
            name,
            widthPx: w,
            heightPx: h,
            hasSoftMask: obj.dict.SMask !== undefined,
            colorSpace: csName,
            filter: isName(f) ? f.v : Array.isArray(f) ? (doc.name(f[0]) ?? null) : null,
            corners: c,
            widthMm: wMm,
            heightMm: hMm,
            rotationDeg: (Math.atan2(tr.y - tl.y, tr.x - tl.x) * 180) / Math.PI,
            matrix,
            dpi: wMm > 0 ? w / (wMm / 25.4) : 0,
            layer: layer(),
          });
        } else if (isStream(obj)) unsupported.add("Form XObject");
        break;
      }
      case "Tj":
      case "TJ": {
        const strings: string[] = [];
        for (const o of operands) {
          if (isStr(o)) strings.push(o.v);
          else if (Array.isArray(o)) for (const x of o) if (isStr(x)) strings.push(x.v);
        }
        report.text.push({ layer: layer(), text: strings.join("") });
        break;
      }
      case "BT":
      case "ET":
      case "Tf":
      case "Td":
      case "TD":
      case "Tm":
      case "T*":
      case "j":
      case "J":
      case "d":
      case "M":
      case "i":
      case "ri":
      case "v":
      case "y":
        break;
      default:
        unsupported.add(op);
    }
    operands = [];
  }
  report.unsupportedOperators = [...unsupported];
  return report;
}

export async function inspectPdf(bytes: Uint8Array): Promise<PdfReport> {
  try {
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 16));
    const ver = /^%PDF-(\d\.\d)/.exec(head);
    if (!ver) return emptyReport(bytes.length, "Not a PDF (no %PDF- header).");
    const doc = new Doc(bytes);
    const root = doc.dict(doc.trailer.Root ?? null);
    if (!root) return emptyReport(bytes.length, "The catalog is missing.");
    const info = doc.dict(doc.trailer.Info ?? null) ?? {};

    // layers
    const ocgNames = new Map<number, string>();
    const nonPrinting: string[] = [];
    const layers: string[] = [];
    const ocp = doc.dict(root.OCProperties ?? null);
    for (const g of doc.arr(ocp?.OCGs ?? null) ?? []) {
      if (!isRef(g)) continue;
      const d = doc.dict(g);
      const name = d ? (doc.str(d.Name ?? null) ?? "") : "";
      ocgNames.set(g.v, name);
      layers.push(name);
      const usage = doc.dict(d?.Usage ?? null);
      const pr = doc.dict(usage?.Print ?? null);
      if (pr && doc.name(pr.PrintState ?? null) === "OFF") nonPrinting.push(name);
    }

    // pages (depth-first, inheriting Resources and MediaBox)
    const pages: PdfPageReport[] = [];
    const spots = new Set<string>();
    const walk = async (nodeRef: V, inh: { resources: V; mediaBox: V }) => {
      const node = doc.dict(nodeRef);
      if (!node) return;
      const next = { resources: node.Resources ?? inh.resources, mediaBox: node.MediaBox ?? inh.mediaBox };
      const kids = doc.arr(node.Kids ?? null);
      if (kids && doc.name(node.Type ?? null) !== "Page") {
        for (const k of kids) await walk(k, next);
        return;
      }
      const pr = await readPage(doc, node, pages.length, next, ocgNames);
      const res = doc.dict(next.resources) ?? {};
      for (const cs of Object.values(doc.dict(res.ColorSpace ?? null) ?? {})) {
        const a = doc.arr(cs);
        if (a && doc.name(a[0]) === "Separation") spots.add(doc.name(a[1]) ?? "");
      }
      pages.push(pr);
    };
    await walk(root.Pages ?? null, { resources: null, mediaBox: null });

    const vp = doc.dict(root.ViewerPreferences ?? null);
    return {
      readable: true,
      version: ver[1],
      title: info.Title !== undefined ? textOf(doc.str(info.Title)) : null,
      producer: info.Producer !== undefined ? textOf(doc.str(info.Producer)) : null,
      creationDate: info.CreationDate !== undefined ? doc.str(info.CreationDate) : null,
      printScaling: vp ? doc.name(vp.PrintScaling ?? null) : null,
      layers,
      nonPrintingLayers: nonPrinting,
      spotColors: [...spots],
      pages,
      bytes: bytes.length,
    };
  } catch (e) {
    return emptyReport(bytes.length, e instanceof Error ? e.message : String(e));
  }
}

function textOf(s: string | null): string | null {
  if (s === null) return null;
  if (s.startsWith("\xfe\xff")) {
    let out = "";
    for (let i = 2; i + 1 < s.length; i += 2) out += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1));
    return out;
  }
  return s;
}
