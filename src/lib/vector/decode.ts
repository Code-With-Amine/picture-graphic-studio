/**
 * Image ingestion (stage 1). Runs in the engine worker (OffscreenCanvas) and on the main thread alike.
 *
 *   • refuses absurdly large files from their header, before the browser tries to decode them,
 *   • honours EXIF orientation and ICC profiles (the browser converts to sRGB),
 *   • keeps straight (non-premultiplied) alpha,
 *   • keeps a working copy of at most MAX_BASE_PIXELS — never touching the original file — and
 *     remembers the picture's true size so the SVG can be written in the picture's own pixels.
 */
import { readImageSize } from "./imageSize";
import type { BaseImage } from "./types";

/** The working copy kept in memory for every run. 4 MP is 16 MB of RGBA. */
export const MAX_BASE_PIXELS = 4_000_000;
/** Pictures larger than this are refused outright: decoding them needs > 0.5 GB. */
export const MAX_SOURCE_PIXELS = 120_000_000;

export class DecodeError extends Error {
  constructor(
    message: string,
    readonly code: "decode" | "too-large" | "memory",
  ) {
    super(message);
    this.name = "DecodeError";
  }
}

type Surface = OffscreenCanvas | HTMLCanvasElement;

function makeCanvas(w: number, h: number): Surface {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function context(c: Surface): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D {
  const g = c.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  if (!g) throw new DecodeError("Canvas 2D is not available in this browser.", "decode");
  return g;
}

/** Halves the picture until it reaches the target, so no step aliases. */
function shrink(src: ImageBitmap, w: number, h: number): Surface {
  let cur: ImageBitmap | Surface = src;
  let cw = src.width;
  let ch = src.height;
  while (cw > w || ch > h) {
    const nw = Math.max(w, Math.ceil(cw / 2));
    const nh = Math.max(h, Math.ceil(ch / 2));
    const c = makeCanvas(nw, nh);
    const g = context(c);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(cur as CanvasImageSource, 0, 0, nw, nh);
    cur = c;
    cw = nw;
    ch = nh;
  }
  return cur as Surface;
}

/** `maxPixels` lets callers that print (not just trace) keep more of the picture than the engine's 4 MP working copy. */
export async function decodeToBase(blob: Blob, maxPixels: number = MAX_BASE_PIXELS): Promise<BaseImage> {
  // Header check first.
  const head = new Uint8Array(await blob.slice(0, 64 * 1024).arrayBuffer());
  const dims = readImageSize(head);
  if (dims && dims.width * dims.height > MAX_SOURCE_PIXELS) {
    const mp = Math.round((dims.width * dims.height) / 1e6);
    throw new DecodeError(`This picture is ${mp} megapixels — too large to process in the browser. Resize it below ${MAX_SOURCE_PIXELS / 1e6} megapixels and try again.`, "too-large");
  }

  let bitmap: ImageBitmap;
  try {
    try {
      bitmap = await createImageBitmap(blob, { imageOrientation: "from-image", premultiplyAlpha: "none" });
    } catch {
      bitmap = await createImageBitmap(blob);
    }
  } catch {
    throw new DecodeError("This file couldn't be decoded. Try PNG, JPEG, WebP, GIF, BMP or AVIF.", "decode");
  }

  const nativeWidth = bitmap.width;
  const nativeHeight = bitmap.height;
  if (nativeWidth < 1 || nativeHeight < 1) {
    bitmap.close();
    throw new DecodeError("This picture has no pixels.", "decode");
  }
  try {
    let w = nativeWidth;
    let h = nativeHeight;
    if (w * h > maxPixels) {
      const k = Math.sqrt(maxPixels / (w * h));
      w = Math.max(1, Math.round(w * k));
      h = Math.max(1, Math.round(h * k));
    }
    const surface = w === nativeWidth && h === nativeHeight ? null : shrink(bitmap, w, h);
    let c: Surface;
    if (surface) c = surface;
    else {
      c = makeCanvas(w, h);
      context(c).drawImage(bitmap, 0, 0);
    }
    const img = context(c).getImageData(0, 0, c.width, c.height);
    return { width: img.width, height: img.height, data: img.data, nativeWidth, nativeHeight };
  } catch (e) {
    if (e instanceof DecodeError) throw e;
    if (e instanceof RangeError) throw new DecodeError("The picture is too large for this device's memory.", "memory");
    throw new DecodeError("This file couldn't be decoded. Try PNG, JPEG, WebP, GIF, BMP or AVIF.", "decode");
  } finally {
    bitmap.close();
  }
}
