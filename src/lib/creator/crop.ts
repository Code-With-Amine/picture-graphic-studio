/** Cropping happens before processing: the engine only ever sees the part of the picture you keep. */
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_CROP = 16;

/** The largest rectangle with the given aspect (w / h) that fits the picture, centred. */
export function fitAspect(srcW: number, srcH: number, aspect: number): CropRect {
  let w = srcW;
  let h = w / aspect;
  if (h > srcH) {
    h = srcH;
    w = h * aspect;
  }
  return { x: (srcW - w) / 2, y: (srcH - h) / 2, w, h };
}

export function isFullImage(r: CropRect, srcW: number, srcH: number): boolean {
  return Math.round(r.x) <= 0 && Math.round(r.y) <= 0 && Math.round(r.w) >= srcW && Math.round(r.h) >= srcH;
}

export async function cropToFile(url: string, rect: CropRect, name: string): Promise<File> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const sx = Math.max(0, Math.round(rect.x));
  const sy = Math.max(0, Math.round(rect.y));
  const w = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(rect.w)));
  const h = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(rect.h)));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) throw new Error("Canvas is not available in this browser.");
  g.imageSmoothingEnabled = false;
  g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("That crop is too large for the browser."))), "image/png"));
  return new File([blob], name, { type: "image/png" });
}
