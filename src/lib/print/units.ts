/** Millimetres, points and pixels. Everything physical in this folder is in millimetres. */

export const MM_PER_INCH = 25.4;
/** PDF user space is 1/72 inch. */
export const PT_PER_MM = 72 / MM_PER_INCH;

export const mmToPt = (mm: number) => mm * PT_PER_MM;
export const ptToMm = (pt: number) => pt / PT_PER_MM;

/** Effective resolution of `px` pixels printed across `mm` millimetres. */
export const dpiOf = (px: number, mm: number) => (mm > 0 ? px / (mm / MM_PER_INCH) : 0);

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** Rounds to `digits` decimals (default 0.001 mm). */
export function round(n: number, digits = 3): number {
  const k = 10 ** digits;
  const r = Math.round(n * k) / k;
  return r === 0 ? 0 : r; // never "-0"
}

/** "63.5 × 88.9 mm" */
export const formatSizeMm = (w: number, h: number) => `${trimZeros(round(w, 1))} × ${trimZeros(round(h, 1))} mm`;
const trimZeros = (n: number) => String(n);

/** Stable short id from a string (FNV-1a, 32 bit, hex). Not cryptographic; used for deterministic ids only. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
