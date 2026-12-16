/** Image loading helpers for the preview studio (browser only). */

export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif";
export const MAX_PHOTO_BYTES = 40 * 1024 * 1024;
/** Longest edge the studio works at. Bigger photos are shrunk (phone photos are 4000+ px). */
export const MAX_PHOTO_EDGE = 2400;

export interface DecodedPhoto {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  name: string;
}

/**
 * Reads a photo, applies its EXIF rotation, and shrinks it to a canvas the studio
 * can work with. The file never leaves the device.
 */
export async function decodePhoto(file: File): Promise<DecodedPhoto> {
  if (file.size > MAX_PHOTO_BYTES) throw new Error("That photo is larger than 40 MB. Please choose a smaller one.");
  if (file.type && !file.type.startsWith("image/")) throw new Error("Please choose an image file (JPEG, PNG or WebP).");

  const decoded = await openImage(file);
  if (!decoded) {
    throw new Error(
      /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
        ? "Your browser can't open HEIC photos. Take the photo as JPEG, or screenshot it, and try again."
        : "We couldn't open that image. Try a JPEG, PNG or WebP photo.",
    );
  }
  try {
    const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser could not prepare the photo.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, width, height);
    return { canvas, width, height, name: file.name };
  } finally {
    decoded.release();
  }
}

interface OpenedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

/**
 * Opens an image file with its EXIF rotation applied. Older browsers reject the `imageOrientation`
 * option (or `createImageBitmap` altogether), so fall back step by step to a plain `<img>`, which
 * every browser orients correctly.
 */
async function openImage(file: File): Promise<OpenedImage | null> {
  if (typeof createImageBitmap === "function") {
    for (const options of [{ imageOrientation: "from-image" as const }, undefined]) {
      try {
        const bitmap = await (options ? createImageBitmap(file, options) : createImageBitmap(file));
        return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
      } catch {
        /* try the next option */
      }
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

/** Loads an image for canvas use. `crossOrigin` keeps the canvas exportable (Supabase serves CORS headers). */
export function loadImage(url: string, crossOrigin = !url.startsWith("blob:") && !url.startsWith("data:")): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load the artwork image."));
    img.src = url;
  });
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/jpeg", quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the image"))), type, quality));
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Reads the 4-channel pixels of a drawable at a reduced size (for analysis). */
export function sampleImage(source: CanvasImageSource & { width: number; height: number }, maxEdge: number): ImageData {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}
