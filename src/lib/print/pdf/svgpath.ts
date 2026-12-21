/**
 * Converts the SVG the vector engine writes into PDF drawing operators, so a vectorised sticker or
 * poster is placed in the print file as real vector paths (never as a picture of them).
 *
 * Supported: <g> and <path> with fill, stroke, stroke-width, stroke-linejoin and fill-rule
 * (inherited from groups); path commands M L H V C S Q T A Z in absolute or relative form.
 * Anything else in the document is reported rather than silently dropped.
 */
import { hexToRgb, num } from "./writer";

type Cmd = { op: string; args: number[] };

export interface SvgPaintState {
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  linejoin: number;
  evenOdd: boolean;
}

export interface SvgToPdfResult {
  /** PDF operators in the SVG's own coordinate system (apply a `cm` before them). */
  ops: string;
  paths: number;
  unsupported: string[];
}

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) out[m[1]] = m[2];
  return out;
}

const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

export function parsePathData(d: string): Cmd[] {
  const cmds: Cmd[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const op = m[1];
    const args = (m[2].match(NUM) ?? []).map(Number);
    const size = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[op.toUpperCase() as "M"];
    if (size === 0) {
      cmds.push({ op, args: [] });
      continue;
    }
    if (args.length === 0 || args.length % size !== 0) throw new Error(`Malformed path data near "${m[0].slice(0, 30)}".`);
    for (let i = 0; i < args.length; i += size) {
      // after the first pair, M/m continue as L/l
      const o = i > 0 && op === "M" ? "L" : i > 0 && op === "m" ? "l" : op;
      cmds.push({ op: o, args: args.slice(i, i + size) });
    }
  }
  return cmds;
}

/** An SVG elliptical arc as cubic Béziers (each at most a quarter turn). */
function arcToBeziers(x1: number, y1: number, rx: number, ry: number, phiDeg: number, large: boolean, sweep: boolean, x2: number, y2: number): number[][] {
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (phiDeg * Math.PI) / 180;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = c * dx + s * dy;
  const y1p = -s * dx + c * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    const k = Math.sqrt(lam);
    rx *= k;
    ry *= k;
  }
  const num1 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num1 / den));
  const cxp = (co * rx * y1p) / ry;
  const cyp = (-co * ry * x1p) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2;
  const cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dth > 0) dth -= 2 * Math.PI;
  else if (sweep && dth < 0) dth += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2) - 1e-9));
  const step = dth / n;
  const k = (4 / 3) * Math.tan(step / 4);
  const out: number[][] = [];
  const pt = (t: number): [number, number, number, number] => {
    const ct = Math.cos(t);
    const st = Math.sin(t);
    return [c * rx * ct - s * ry * st + cx, s * rx * ct + c * ry * st + cy, -c * rx * st - s * ry * ct, -s * rx * st + c * ry * ct];
  };
  let t = th1;
  for (let i = 0; i < n; i++) {
    const a = pt(t);
    const b = pt(t + step);
    out.push([a[0] + k * a[2], a[1] + k * a[3], b[0] - k * b[2], b[1] - k * b[3], b[0], b[1]]);
    t += step;
  }
  // land exactly on the requested end point
  const last = out[out.length - 1];
  last[4] = x2;
  last[5] = y2;
  return out;
}

/** One path's data as PDF path-construction operators. */
export function pathToPdf(d: string): string {
  let out = "";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let pc: [number, number] | null = null; // previous cubic control (for S)
  let pq: [number, number] | null = null; // previous quadratic control (for T)
  const P = (x: number, y: number) => `${num(x, 2)} ${num(y, 2)}`;
  for (const { op, args } of parsePathData(d)) {
    const rel = op === op.toLowerCase();
    const O = op.toUpperCase();
    const ax = (v: number) => (rel ? cx + v : v);
    const ay = (v: number) => (rel ? cy + v : v);
    switch (O) {
      case "M": {
        cx = ax(args[0]);
        cy = ay(args[1]);
        sx = cx;
        sy = cy;
        out += `${P(cx, cy)} m\n`;
        pc = pq = null;
        break;
      }
      case "L": {
        cx = ax(args[0]);
        cy = ay(args[1]);
        out += `${P(cx, cy)} l\n`;
        pc = pq = null;
        break;
      }
      case "H": {
        cx = rel ? cx + args[0] : args[0];
        out += `${P(cx, cy)} l\n`;
        pc = pq = null;
        break;
      }
      case "V": {
        cy = rel ? cy + args[0] : args[0];
        out += `${P(cx, cy)} l\n`;
        pc = pq = null;
        break;
      }
      case "C": {
        const x1 = ax(args[0]);
        const y1 = ay(args[1]);
        const x2 = ax(args[2]);
        const y2 = ay(args[3]);
        const x = ax(args[4]);
        const y = ay(args[5]);
        out += `${P(x1, y1)} ${P(x2, y2)} ${P(x, y)} c\n`;
        pc = [x2, y2];
        pq = null;
        cx = x;
        cy = y;
        break;
      }
      case "S": {
        const x1 = pc ? 2 * cx - pc[0] : cx;
        const y1 = pc ? 2 * cy - pc[1] : cy;
        const x2 = ax(args[0]);
        const y2 = ay(args[1]);
        const x = ax(args[2]);
        const y = ay(args[3]);
        out += `${P(x1, y1)} ${P(x2, y2)} ${P(x, y)} c\n`;
        pc = [x2, y2];
        pq = null;
        cx = x;
        cy = y;
        break;
      }
      case "Q":
      case "T": {
        let qx: number;
        let qy: number;
        let x: number;
        let y: number;
        if (O === "Q") {
          qx = ax(args[0]);
          qy = ay(args[1]);
          x = ax(args[2]);
          y = ay(args[3]);
        } else {
          qx = pq ? 2 * cx - pq[0] : cx;
          qy = pq ? 2 * cy - pq[1] : cy;
          x = ax(args[0]);
          y = ay(args[1]);
        }
        out += `${P(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy))} ${P(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y))} ${P(x, y)} c\n`;
        pq = [qx, qy];
        pc = null;
        cx = x;
        cy = y;
        break;
      }
      case "A": {
        const x = ax(args[5]);
        const y = ay(args[6]);
        for (const b of arcToBeziers(cx, cy, args[0], args[1], args[2], args[3] !== 0, args[4] !== 0, x, y)) out += `${P(b[0], b[1])} ${P(b[2], b[3])} ${P(b[4], b[5])} c\n`;
        cx = x;
        cy = y;
        pc = pq = null;
        break;
      }
      case "Z": {
        out += "h\n";
        cx = sx;
        cy = sy;
        pc = pq = null;
        break;
      }
    }
  }
  return out;
}

const colour = (v: string | undefined, fallback: string | null): string | null => {
  if (v === undefined) return fallback;
  if (v === "none") return null;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  if (/^#[0-9a-f]{3}$/i.test(v)) return "#" + v.slice(1).replace(/./g, "$&$&");
  throw new Error(`Unsupported colour "${v}" in the vector artwork.`);
};

/**
 * `inner` is the SVG fragment the engine returns (everything inside <svg>). Colours are written in
 * the sRGB colour space `/CS_sRGB`, which the page must define.
 */
export function svgInnerToPdf(inner: string): SvgToPdfResult {
  const unsupported = new Set<string>();
  let ops = "";
  let paths = 0;
  const stack: SvgPaintState[] = [{ fill: "#000000", stroke: null, strokeWidth: 1, linejoin: 0, evenOdd: false }];
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  const colourOps = (hex: string, stroke: boolean) => {
    const [r, g, b] = hexToRgb(hex);
    return `/CS_sRGB ${stroke ? "CS" : "cs"} ${num(r, 4)} ${num(g, 4)} ${num(b, 4)} ${stroke ? "SC" : "sc"}\n`;
  };
  while ((m = tag.exec(inner))) {
    const [, closing, name, attrSrc, selfClose] = m;
    if (name === "g") {
      if (closing) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const a = parseAttrs(attrSrc);
      const cur = stack[stack.length - 1];
      const next: SvgPaintState = {
        fill: colour(a.fill, cur.fill),
        stroke: colour(a.stroke, cur.stroke),
        strokeWidth: a["stroke-width"] ? Number(a["stroke-width"]) : cur.strokeWidth,
        linejoin: a["stroke-linejoin"] ? ({ miter: 0, round: 1, bevel: 2 }[a["stroke-linejoin"]] ?? 0) : cur.linejoin,
        evenOdd: a["fill-rule"] ? a["fill-rule"] === "evenodd" : cur.evenOdd,
      };
      if (a.transform || a.opacity || a["fill-opacity"] || a["clip-path"] || a.filter) unsupported.add(`<g> with ${["transform", "opacity", "fill-opacity", "clip-path", "filter"].filter((k) => a[k]).join(", ")}`);
      if (selfClose) continue;
      stack.push(next);
    } else if (name === "path") {
      if (closing) continue;
      const a = parseAttrs(attrSrc);
      const cur = stack[stack.length - 1];
      const fill = colour(a.fill, cur.fill);
      const stroke = colour(a.stroke, cur.stroke);
      const sw = a["stroke-width"] ? Number(a["stroke-width"]) : cur.strokeWidth;
      const evenOdd = a["fill-rule"] ? a["fill-rule"] === "evenodd" : cur.evenOdd;
      if (!a.d) continue;
      if (a.transform || a.opacity || a["fill-opacity"] || a["stroke-opacity"]) unsupported.add("<path> with transform or opacity");
      let body = "";
      if (fill) body += colourOps(fill, false);
      if (stroke) body += colourOps(stroke, true) + `${num(sw, 3)} w ${cur.linejoin} j\n`;
      body += pathToPdf(a.d);
      body += fill && stroke ? (evenOdd ? "B*\n" : "B\n") : fill ? (evenOdd ? "f*\n" : "f\n") : stroke ? "S\n" : "n\n";
      ops += body;
      paths++;
    } else if (name === "svg" || name === "defs") {
      continue;
    } else if (!closing) {
      unsupported.add(`<${name}>`);
    }
  }
  return { ops, paths, unsupported: [...unsupported] };
}
