/**
 * A minimal, deterministic PDF writer: objects, Flate streams, a classic cross-reference table.
 * It exists because print production needs things the general-purpose export libraries do not
 * expose — optional-content layers, a Separation (spot) colour for the cut path, page boxes and
 * "do not scale when printing" — and because everything it writes can be read back and measured.
 */
import { deflate, sha256Hex } from "../deflate";

export const ascii = (s: string): Uint8Array => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
};

/** A number as PDF wants it: no exponent, no "-0", at most `digits` decimals. */
export function num(n: number, digits = 3): string {
  if (!Number.isFinite(n)) throw new Error(`Cannot write a non-finite number to a PDF (${n}).`);
  const k = 10 ** digits;
  let r = Math.round(n * k) / k;
  if (r === 0) r = 0;
  let s = r.toFixed(digits);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}

/** A PDF text string: plain ASCII in parentheses, anything else as UTF-16BE hex. */
export function pdfText(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return `(${s.replace(/([\\()])/g, "\\$1")})`;
  let hex = "FEFF";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c > 0xffff) {
      const v = c - 0x10000;
      hex += (0xd800 + (v >> 10)).toString(16).padStart(4, "0") + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, "0");
    } else hex += c.toString(16).padStart(4, "0");
  }
  return `<${hex.toUpperCase()}>`;
}

export const pdfName = (s: string) => "/" + s.replace(/[^A-Za-z0-9_.-]/g, (c) => "#" + c.charCodeAt(0).toString(16).padStart(2, "0"));

/** "D:20261220101500Z" */
export function pdfDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error("Invalid date for the PDF.");
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `D:${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

export class PdfBuilder {
  private readonly objs: Array<Uint8Array | null> = [null];

  /** Reserves an object number so it can be referenced before it is written. */
  reserve(): number {
    this.objs.push(null);
    return this.objs.length - 1;
  }

  set(n: number, body: string | Uint8Array) {
    this.objs[n] = typeof body === "string" ? ascii(body) : body;
  }

  add(body: string | Uint8Array): number {
    const n = this.reserve();
    this.set(n, body);
    return n;
  }

  /** Writes a stream object. `dict` holds the entries other than Length and Filter. */
  async addStream(dict: string, data: Uint8Array, compress = true, at?: number): Promise<number> {
    const n = at ?? this.reserve();
    const body = compress ? await deflate(data) : data;
    const head = ascii(`<< ${dict} ${compress ? "/Filter /FlateDecode " : ""}/Length ${body.length} >>\nstream\n`);
    const tail = ascii("\nendstream");
    const out = new Uint8Array(head.length + body.length + tail.length);
    out.set(head, 0);
    out.set(body, head.length);
    out.set(tail, head.length + body.length);
    this.set(n, out);
    return n;
  }

  async build(root: number, info: number): Promise<Uint8Array> {
    const header = new Uint8Array([...ascii("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);
    const chunks: Uint8Array[] = [header];
    const offsets: number[] = [0];
    let pos = header.length;
    for (let n = 1; n < this.objs.length; n++) {
      const body = this.objs[n];
      if (!body) throw new Error(`PDF object ${n} was reserved but never written.`);
      offsets[n] = pos;
      const open = ascii(`${n} 0 obj\n`);
      const close = ascii("\nendobj\n");
      chunks.push(open, body, close);
      pos += open.length + body.length + close.length;
    }
    const size = this.objs.length;
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let n = 1; n < size; n++) xref += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
    // the file identifier is a hash of everything before the trailer, so it never changes for the same content
    const body = concat([...chunks, ascii(xref)]);
    const id = (await sha256Hex(body)).slice(0, 32).toUpperCase();
    const trailer = `trailer\n<< /Size ${size} /Root ${root} 0 R /Info ${info} 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${pos}\n%%EOF\n`;
    return concat([body, ascii(trailer)]);
  }
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** "#rrggbb" → [r, g, b] in 0–1. */
export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`"${hex}" is not a #rrggbb colour.`);
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/** sRGB described in PDF's own terms (CalRGB), so colours are tagged rather than "whatever the device does". */
export const SRGB_COLORSPACE = "[/CalRGB << /WhitePoint [0.9505 1 1.089] /Gamma [2.2 2.2 2.2] /Matrix [0.4124 0.2126 0.0193 0.3576 0.7152 0.1192 0.1805 0.0722 0.9505] >>]";
