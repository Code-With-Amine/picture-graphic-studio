/**
 * Perceptual colour helpers (OKLab, Björn Ottosson, public domain).
 *
 * Every distance in the vector engine is measured in OKLab, multiplied by 100 so that
 * numbers read like ΔE: ≈1 is barely visible, ≈2–3 is noticeable side by side, ≥10 is clearly
 * a different colour. RGB distance is a poor stand-in — it over-weights green and treats a
 * dark blue and a dark grey as "close".
 *
 * Plain OKLab exaggerates differences between near-blacks (pure black vs #040404 would count as ΔE≈10).
 * Lightness therefore goes through Ottosson's "toe" curve, which behaves like CIELAB's L* in the
 * shadows, so noise on dark areas is not mistaken for different colours.
 */

const K1 = 0.206;
const K2 = 0.03;
const K3 = (1 + K1) / (1 + K2);
/** OKLab L (0–1) → perceptual lightness with a gentle toe. */
function toe(x: number): number {
  const t = K3 * x - K1;
  return 0.5 * (t + Math.sqrt(t * t + 4 * K2 * K3 * x));
}
function toeInv(x: number): number {
  return (x * x + K1 * x) / (K3 * (x + K2));
}

const SRGB_TO_LINEAR = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return t;
})();

type Out = Float32Array | Float64Array | number[];

/** 8-bit sRGB (integers 0–255) → OKLab ×100, written to out[o..o+2]. */
export function rgbToOklab(r: number, g: number, b: number, out: Out, o = 0): void {
  const lr = SRGB_TO_LINEAR[r];
  const lg = SRGB_TO_LINEAR[g];
  const lb = SRGB_TO_LINEAR[b];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  out[o] = 100 * toe(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s);
  out[o + 1] = 100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s);
  out[o + 2] = 100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

function toLinearF(v: number): number {
  const c = Math.min(1, Math.max(0, v / 255));
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Same as rgbToOklab but for fractional channel values. */
export function rgbToOklabF(r: number, g: number, b: number, out: Out, o = 0): void {
  const lr = toLinearF(r);
  const lg = toLinearF(g);
  const lb = toLinearF(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  out[o] = 100 * toe(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s);
  out[o + 1] = 100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s);
  out[o + 2] = 100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

function fromLinear(v: number): number {
  const c = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(c * 255)));
}

/** OKLab ×100 → 8-bit sRGB, clamped to the gamut. */
export function oklabToRgb(L: number, A: number, B: number): [number, number, number] {
  const l0 = toeInv(Math.min(1, Math.max(0, L / 100)));
  const a0 = A / 100;
  const b0 = B / 100;
  const l_ = l0 + 0.3963377774 * a0 + 0.2158037573 * b0;
  const m_ = l0 - 0.1055613458 * a0 - 0.0638541728 * b0;
  const s_ = l0 - 0.0894841775 * a0 - 1.291485548 * b0;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** Euclidean distance between two OKLab ×100 triples. */
export function deltaE(a: ArrayLike<number>, ao: number, b: ArrayLike<number>, bo: number): number {
  const dl = a[ao] - b[bo];
  const da = a[ao + 1] - b[bo + 1];
  const db = a[ao + 2] - b[bo + 2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "").trim();
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const v = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(v)) return [0, 0, 0];
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** True for strings like #abc or #aabbcc. */
export function isHexColor(s: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());
}

/** Relative luminance (WCAG) of an 8-bit sRGB colour, 0–1. */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * SRGB_TO_LINEAR[r] + 0.7152 * SRGB_TO_LINEAR[g] + 0.0722 * SRGB_TO_LINEAR[b];
}

/** Deterministic PRNG so the same image + settings always gives the same graphic. */
export function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
