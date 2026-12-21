/**
 * Pixel and file-header helpers for print files: resampling that never fringes transparent edges,
 * and a reader for the few JPEG facts that decide whether the original bytes can go into a PDF as is.
 */
import type { Raster } from "./types";
import { assembleIccProfile, isSrgbProfile, type IccChunk } from "./icc";

/** Halves a straight-alpha RGBA picture, averaging in premultiplied space so edges don't pick up dark halos. */
function halveRgba(src: Raster): Raster {
  const w = Math.max(1, src.width >> 1);
  const h = Math.max(1, src.height >> 1);
  const out = new Uint8ClampedArray(w * h * 4);
  const s = src.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.min(src.width - 1, x * 2);
      const y0 = Math.min(src.height - 1, y * 2);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const y1 = Math.min(src.height - 1, y0 + 1);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const i of [(y0 * src.width + x0) * 4, (y0 * src.width + x1) * 4, (y1 * src.width + x0) * 4, (y1 * src.width + x1) * 4]) {
        const al = s[i + 3];
        r += s[i] * al;
        g += s[i + 1] * al;
        b += s[i + 2] * al;
        a += al;
      }
      const o = (y * w + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round(a / 4);
    }
  }
  return { width: w, height: h, data: out };
}

/** Bilinear resize of a straight-alpha picture (premultiplied while mixing). */
function resizeRgba(src: Raster, w: number, h: number): Raster {
  const out = new Uint8ClampedArray(w * h * 4);
  const s = src.data;
  const kx = src.width / w;
  const ky = src.height / h;
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) * ky - 0.5;
    const y0 = Math.max(0, Math.floor(fy));
    const y1 = Math.min(src.height - 1, y0 + 1);
    const ty = Math.min(1, Math.max(0, fy - y0));
    for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) * kx - 0.5;
      const x0 = Math.max(0, Math.floor(fx));
      const x1 = Math.min(src.width - 1, x0 + 1);
      const tx = Math.min(1, Math.max(0, fx - x0));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const mix = (xx: number, yy: number, wgt: number) => {
        const i = (yy * src.width + xx) * 4;
        const al = s[i + 3] * wgt;
        r += s[i] * al;
        g += s[i + 1] * al;
        b += s[i + 2] * al;
        a += al;
      };
      mix(x0, y0, (1 - tx) * (1 - ty));
      mix(x1, y0, tx * (1 - ty));
      mix(x0, y1, (1 - tx) * ty);
      mix(x1, y1, tx * ty);
      const o = (y * w + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a);
        out[o + 1] = Math.round(g / a);
        out[o + 2] = Math.round(b / a);
      }
      out[o + 3] = Math.round(a);
    }
  }
  return { width: w, height: h, data: out };
}

/** Shrinks a picture to `width` pixels across (never enlarges). */
export function downscaleRgba(src: Raster, width: number): Raster {
  if (width >= src.width) return src;
  let cur = src;
  while (cur.width / 2 >= width && cur.width > 2 && cur.height > 2) cur = halveRgba(cur);
  if (cur.width === width) return cur;
  return resizeRgba(cur, width, Math.max(1, Math.round((cur.height * width) / cur.width)));
}

export interface AlphaSummary {
  hasAlpha: boolean;
  /** Fraction of pixels that are fully opaque (alpha 255). */
  opaqueFraction: number;
}

export function summariseAlpha(r: Raster): AlphaSummary {
  let opaque = 0;
  const n = r.width * r.height;
  for (let i = 0; i < n; i++) if (r.data[i * 4 + 3] === 255) opaque++;
  return { hasAlpha: opaque < n, opaqueFraction: n ? opaque / n : 1 };
}

export interface JpegFacts {
  width: number;
  height: number;
  components: number;
  bitsPerComponent: number;
  /** EXIF orientation 1–8 (1 = upright, also when there is no EXIF). */
  orientation: number;
  hasIccProfile: boolean;
  /** The embedded profile is plain sRGB, so leaving it out of a PDF changes nothing. False with no profile at all. */
  iccIsSrgb: boolean;
  /** An Adobe APP14 marker (CMYK / YCCK JPEGs usually have one, with inverted channels). */
  hasAdobeMarker: boolean;
}

export function readJpegFacts(b: Uint8Array): JpegFacts | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let o = 2;
  let orientation = 1;
  let icc = false;
  const iccChunks: IccChunk[] = [];
  let adobe = false;
  const u16 = (p: number) => (b[p] << 8) | b[p + 1];
  while (o + 4 < b.length) {
    if (b[o] !== 0xff) {
      o++;
      continue;
    }
    const m = b[o + 1];
    if (m === 0xff) {
      o++;
      continue;
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      o += 2;
      continue;
    }
    const len = u16(o + 2);
    if (m === 0xe1 && b[o + 4] === 0x45 && b[o + 5] === 0x78 && b[o + 6] === 0x69 && b[o + 7] === 0x66) {
      // Exif: TIFF header at o + 10
      const t = o + 10;
      const le = b[t] === 0x49;
      const r16 = (p: number) => (le ? b[p] | (b[p + 1] << 8) : (b[p] << 8) | b[p + 1]);
      const r32 = (p: number) => (le ? (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0 : ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0);
      const ifd = t + r32(t + 4);
      if (ifd + 2 < b.length) {
        const count = r16(ifd);
        for (let i = 0; i < count; i++) {
          const e = ifd + 2 + i * 12;
          if (e + 12 > b.length) break;
          if (r16(e) === 0x0112) orientation = r16(e + 8) || 1;
        }
      }
    }
    if (m === 0xe2 && b[o + 4] === 0x49 && b[o + 5] === 0x43 && b[o + 6] === 0x43) {
      icc = true;
      // "ICC_PROFILE\0", then this piece's number and the piece count, then its share of the profile
      if (len >= 18 && o + 2 + len <= b.length) iccChunks.push({ seq: b[o + 16], count: b[o + 17], data: b.subarray(o + 18, o + 2 + len) });
    }
    if (m === 0xee && b[o + 4] === 0x41 && b[o + 5] === 0x64 && b[o + 6] === 0x6f) adobe = true;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { height: u16(o + 5), width: u16(o + 7), bitsPerComponent: b[o + 4], components: b[o + 9], orientation, hasIccProfile: icc, iccIsSrgb: icc && isSrgbProfile(assembleIccProfile(iccChunks)), hasAdobeMarker: adobe };
    }
    o += 2 + len;
  }
  return null;
}

/** Whether the original JPEG bytes can be placed in a PDF without changing how the picture looks. */
export function jpegEmbedProblem(f: JpegFacts | null): string | null {
  if (!f) return "not a JPEG";
  if (f.bitsPerComponent !== 8) return "not 8-bit";
  if (f.components !== 1 && f.components !== 3) return "CMYK JPEG";
  if (f.orientation !== 1) return "rotated by EXIF orientation";
  if (f.hasIccProfile && !f.iccIsSrgb) return "has a colour profile other than sRGB that would be lost";
  return null;
}
