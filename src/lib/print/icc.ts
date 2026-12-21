/**
 * Reading just enough of an ICC colour profile to answer one question: is this plain sRGB?
 *
 * A JPEG can be placed in a PDF byte for byte (no re-compression, nothing lost) only when its colours mean the same
 * thing in the PDF as they did in the file. A PDF written with DeviceRGB colours is read as sRGB, so an sRGB profile
 * can be left out safely; any other profile (Display P3 from a phone, Adobe RGB from a camera) would change the colours,
 * so those pictures are decoded and converted to sRGB instead. This file only recognises the common matrix/TRC
 * kind of sRGB profile; anything it does not understand counts as "not sRGB", which is the safe answer.
 */

/** The sRGB colorants as stored in ICC profiles (adapted to the D50 profile connection space), as X, Y, Z. */
const SRGB_COLORANTS: Record<"rXYZ" | "gXYZ" | "bXYZ", [number, number, number]> = {
  rXYZ: [0.436, 0.2225, 0.0139],
  gXYZ: [0.3851, 0.7169, 0.0971],
  bXYZ: [0.1431, 0.0606, 0.7141],
};

/** How far a colorant may be from sRGB's, and how far the tone curve may be from sRGB's at mid-grey. */
const COLORANT_TOLERANCE = 0.006;
const CURVE_TOLERANCE = 0.012;

const u16 = (b: Uint8Array, p: number) => (b[p] << 8) | b[p + 1];
const u32 = (b: Uint8Array, p: number) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
const s15 = (b: Uint8Array, p: number) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) / 65536;
const sig = (b: Uint8Array, p: number) => String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);

export interface IccChunk {
  /** 1-based position of this piece. */
  seq: number;
  /** How many pieces the profile was split into. */
  count: number;
  data: Uint8Array;
}

/** Joins the pieces a JPEG stores a profile in (one per APP2 marker). Null when pieces are missing or repeated. */
export function assembleIccProfile(chunks: IccChunk[]): Uint8Array | null {
  if (!chunks.length) return null;
  const count = chunks[0].count;
  if (count < 1 || chunks.length !== count || chunks.some((c) => c.count !== count)) return null;
  const ordered = [...chunks].sort((a, b) => a.seq - b.seq);
  if (ordered.some((c, i) => c.seq !== i + 1)) return null;
  const total = ordered.reduce((n, c) => n + c.data.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of ordered) {
    out.set(c.data, at);
    at += c.data.length;
  }
  return out;
}

/** The value of a tone-reproduction curve tag at the input `x` (0–1), or null when it is a kind this file does not read. */
function curveAt(p: Uint8Array, offset: number, size: number, x: number): number | null {
  if (offset + 12 > p.length || size < 12) return null;
  const type = sig(p, offset);
  if (type === "curv") {
    const n = u32(p, offset + 8);
    if (n === 0) return x;
    if (n === 1) return offset + 14 <= p.length ? x ** (u16(p, offset + 12) / 256) : null;
    if (offset + 12 + n * 2 > p.length) return null;
    const pos = x * (n - 1);
    const i = Math.min(n - 2, Math.floor(pos));
    const a = u16(p, offset + 12 + i * 2) / 65535;
    const b = u16(p, offset + 12 + (i + 1) * 2) / 65535;
    return a + (b - a) * (pos - i);
  }
  if (type === "para") {
    const fn = u16(p, offset + 8);
    const counts = [1, 3, 4, 5, 7];
    if (fn > 4 || offset + 12 + counts[fn] * 4 > p.length) return null;
    const v = Array.from({ length: counts[fn] }, (_, i) => s15(p, offset + 12 + i * 4));
    const [g, a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = v;
    switch (fn) {
      case 0:
        return x ** g;
      case 1:
        return x >= -b / a ? (a * x + b) ** g : 0;
      case 2:
        return x >= -b / a ? (a * x + b) ** g + c : c;
      case 3:
        return x >= d ? (a * x + b) ** g : c * x;
      default:
        return x >= d ? (a * x + b) ** g + e : c * x + f;
    }
  }
  return null;
}

/** The sRGB tone curve (decoded value for an encoded 0–1 input). */
const srgbDecode = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);

/** True only for an RGB matrix/TRC profile whose colorants and tone curves match sRGB. */
export function isSrgbProfile(p: Uint8Array | null): boolean {
  if (!p || p.length < 132) return false;
  if (sig(p, 36) !== "acsp" || sig(p, 16) !== "RGB ") return false;
  const n = u32(p, 128);
  if (n < 1 || n > 100 || 132 + n * 12 > p.length) return false;
  const tags = new Map<string, { offset: number; size: number }>();
  for (let i = 0; i < n; i++) {
    const e = 132 + i * 12;
    const offset = u32(p, e + 4);
    const size = u32(p, e + 8);
    if (offset + size > p.length) continue;
    tags.set(sig(p, e), { offset, size });
  }
  for (const [name, want] of Object.entries(SRGB_COLORANTS)) {
    const t = tags.get(name);
    if (!t || t.size < 20 || sig(p, t.offset) !== "XYZ ") return false;
    for (let k = 0; k < 3; k++) if (Math.abs(s15(p, t.offset + 8 + k * 4) - want[k]) > COLORANT_TOLERANCE) return false;
  }
  const mid = srgbDecode(0.5);
  for (const name of ["rTRC", "gTRC", "bTRC"]) {
    const t = tags.get(name);
    if (!t) return false;
    const y = curveAt(p, t.offset, t.size, 0.5);
    if (y === null || Math.abs(y - mid) > CURVE_TOLERANCE) return false;
  }
  return true;
}
