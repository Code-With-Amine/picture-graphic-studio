/**
 * Print metadata for raster exports. Canvas encoders write no resolution, so a "300 dpi poster" would
 * open at 72 dpi (four times too large) in design software. These helpers patch the finished file:
 *   PNG  → a pHYs chunk (pixels per metre)
 *   JPEG → the density fields of the JFIF header (dots per inch)
 * Both are tiny, dependency-free and covered by tests.
 */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u16 = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const isPng = (b: Uint8Array) => b.length > 33 && PNG_SIG.every((v, i) => b[i] === v);
export const isJpeg = (b: Uint8Array) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export const dpiToPixelsPerMetre = (dpi: number) => Math.round(dpi / 0.0254);

/** Returns a copy of the PNG with a pHYs chunk declaring `dpi`. Any existing pHYs is replaced. */
export function setPngDpi(png: Uint8Array, dpi: number): Uint8Array {
  if (!isPng(png)) throw new Error("Not a PNG file.");
  const ppm = dpiToPixelsPerMetre(dpi);
  const chunk = new Uint8Array(21);
  const v = new DataView(chunk.buffer);
  v.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  v.setUint32(8, ppm);
  v.setUint32(12, ppm);
  chunk[16] = 1; // unit: metre
  v.setUint32(17, crc32(chunk, 4, 17));

  const parts: Uint8Array[] = [png.subarray(0, 8)];
  let o = 8;
  let inserted = false;
  while (o + 12 <= png.length) {
    const len = u32(png, o);
    const type = String.fromCharCode(png[o + 4], png[o + 5], png[o + 6], png[o + 7]);
    const end = o + 12 + len;
    if (type !== "pHYs") parts.push(png.subarray(o, end));
    if (type === "IHDR" && !inserted) {
      parts.push(chunk);
      inserted = true;
    }
    o = end;
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export interface PngInfo {
  width: number;
  height: number;
  bitDepth: number;
  /** 0 grey · 2 RGB · 3 palette · 4 grey+alpha · 6 RGBA */
  colorType: number;
  dpi: number | null;
}

export function readPngInfo(png: Uint8Array): PngInfo | null {
  if (!isPng(png)) return null;
  let dpi: number | null = null;
  let o = 8;
  while (o + 12 <= png.length) {
    const len = u32(png, o);
    const type = String.fromCharCode(png[o + 4], png[o + 5], png[o + 6], png[o + 7]);
    if (type === "pHYs" && len === 9 && png[o + 16] === 1) dpi = Math.round(u32(png, o + 8) * 0.0254);
    if (type === "IDAT") break;
    o += 12 + len;
  }
  return { width: u32(png, 16), height: u32(png, 20), bitDepth: png[24], colorType: png[25], dpi };
}

/** Returns a copy of the JPEG whose JFIF header declares `dpi` (a JFIF header is added if missing). */
export function setJpegDpi(jpg: Uint8Array, dpi: number): Uint8Array {
  if (!isJpeg(jpg)) throw new Error("Not a JPEG file.");
  const d = Math.min(65535, Math.max(1, Math.round(dpi)));
  const hasJfif = jpg[2] === 0xff && jpg[3] === 0xe0 && jpg[6] === 0x4a && jpg[7] === 0x46 && jpg[8] === 0x49 && jpg[9] === 0x46;
  if (hasJfif) {
    const out = jpg.slice();
    out[13] = 1; // units: dots per inch
    out[14] = d >> 8;
    out[15] = d & 255;
    out[16] = d >> 8;
    out[17] = d & 255;
    return out;
  }
  const jfif = Uint8Array.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, d >> 8, d & 255, d >> 8, d & 255, 0, 0]);
  const out = new Uint8Array(jpg.length + jfif.length);
  out.set(jpg.subarray(0, 2), 0);
  out.set(jfif, 2);
  out.set(jpg.subarray(2), 2 + jfif.length);
  return out;
}

export interface JpegInfo {
  width: number;
  height: number;
  dpi: number | null;
}

export function readJpegInfo(jpg: Uint8Array): JpegInfo | null {
  if (!isJpeg(jpg)) return null;
  let dpi: number | null = null;
  if (jpg[2] === 0xff && jpg[3] === 0xe0 && jpg[6] === 0x4a && jpg[7] === 0x46) {
    const units = jpg[13];
    const x = u16(jpg, 14);
    if (units === 1) dpi = x;
    else if (units === 2) dpi = Math.round(x * 2.54);
  }
  let o = 2;
  while (o + 9 < jpg.length) {
    if (jpg[o] !== 0xff) {
      o++;
      continue;
    }
    const m = jpg[o + 1];
    if (m === 0xff) {
      o++;
      continue;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: u16(jpg, o + 5), width: u16(jpg, o + 7), dpi };
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      o += 2;
      continue;
    }
    o += 2 + u16(jpg, o + 2);
  }
  return null;
}
