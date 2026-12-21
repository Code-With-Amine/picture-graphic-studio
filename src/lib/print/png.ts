/**
 * A small, deterministic PNG encoder (8-bit RGBA, straight alpha). Prepared artwork is stored with
 * this instead of canvas.toBlob so that colours are never touched by a browser's premultiplied
 * round trip, the resolution is written into the file, and the same pixels always give the same bytes.
 */
import { crc32, dpiToPixelsPerMetre } from "../export/metadata";
import { deflate } from "./deflate";
import type { Raster } from "./types";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

/** Picks Sub or Up (or none) per row, whichever leaves the smallest residual. */
function filterRows(raster: Raster): Uint8Array {
  const { width: w, height: h, data } = raster;
  const stride = w * 4;
  const out = new Uint8Array((stride + 1) * h);
  const none = new Uint8Array(stride);
  const sub = new Uint8Array(stride);
  const up = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const row = y * stride;
    let sNone = 0;
    let sSub = 0;
    let sUp = 0;
    for (let i = 0; i < stride; i++) {
      const v = data[row + i];
      const left = i >= 4 ? data[row + i - 4] : 0;
      const above = y > 0 ? data[row - stride + i] : 0;
      none[i] = v;
      sub[i] = (v - left) & 255;
      up[i] = (v - above) & 255;
      sNone += none[i] < 128 ? none[i] : 256 - none[i];
      sSub += sub[i] < 128 ? sub[i] : 256 - sub[i];
      sUp += up[i] < 128 ? up[i] : 256 - up[i];
    }
    const o = y * (stride + 1);
    if (sSub <= sNone && sSub <= sUp) {
      out[o] = 1;
      out.set(sub, o + 1);
    } else if (sUp <= sNone) {
      out[o] = 2;
      out.set(up, o + 1);
    } else {
      out[o] = 0;
      out.set(none, o + 1);
    }
  }
  return out;
}

export interface PngOptions {
  /** Written as the pixel density. */
  dpi?: number;
}

export async function encodePng(raster: Raster, opts: PngOptions = {}): Promise<Uint8Array> {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, raster.width);
  dv.setUint32(4, raster.height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const parts: Uint8Array[] = [new Uint8Array(SIGNATURE), chunk("IHDR", ihdr), chunk("sRGB", new Uint8Array([0]))];
  if (opts.dpi) {
    const phys = new Uint8Array(9);
    const pv = new DataView(phys.buffer);
    pv.setUint32(0, dpiToPixelsPerMetre(opts.dpi));
    pv.setUint32(4, dpiToPixelsPerMetre(opts.dpi));
    phys[8] = 1;
    parts.push(chunk("pHYs", phys));
  }
  parts.push(chunk("IDAT", await deflate(filterRows(raster))), chunk("IEND", new Uint8Array(0)));
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
