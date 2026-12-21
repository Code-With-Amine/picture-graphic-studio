/**
 * Small drawing helpers for the gallery scenes. Everything here is deterministic: a seed in, the same pixels out.
 * Browser only (canvas).
 */

export type Ctx = CanvasRenderingContext2D;

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

export function context(c: HTMLCanvasElement): Ctx {
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Your browser could not create a drawing surface.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function hex(c: string, alpha = 1): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (!m) return c;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})`;
}

/** Mixes two #rrggbb colours (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const pa = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(a)!;
  const pb = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(b)!;
  const ch = (i: number) => Math.round(lerp(parseInt(pa[i], 16), parseInt(pb[i], 16), t)).toString(16).padStart(2, "0");
  return `#${ch(1)}${ch(2)}${ch(3)}`;
}

/** Fine film-like grain over the whole canvas, from a seeded tile, so flat colours look like surfaces. */
export function grain(ctx: Ctx, width: number, height: number, amount: number, seed: number, scale = 1): void {
  const size = 256;
  const tile = makeCanvas(size, size);
  const tctx = context(tile);
  const img = tctx.createImageData(size, size);
  const r = rng(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = (r() + r() + r() - 1.5) * 255;
    const d = v > 0 ? 255 : 0;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = d;
    img.data[i + 3] = Math.min(255, Math.abs(v) * amount);
  }
  tctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = scale !== 1 ? false : true;
  ctx.scale(scale, scale);
  const pattern = ctx.createPattern(tile, "repeat");
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width / scale, height / scale);
  }
  ctx.restore();
}

/**
 * Draws only the SHADOW of a path: the shape itself is drawn far outside the canvas and its shadow is offset back
 * in. The result is a soft, correctly blurred shadow with no hard edge of the object in it.
 */
export function castShadow(ctx: Ctx, trace: (c: Ctx, dx: number) => void, o: { blur: number; alpha: number; dx?: number; dy?: number; color?: string; evenodd?: boolean }): void {
  const far = 20000;
  ctx.save();
  ctx.shadowColor = o.color ?? `rgba(30,22,14,${o.alpha})`;
  ctx.shadowBlur = o.blur;
  ctx.shadowOffsetX = far + (o.dx ?? 0);
  ctx.shadowOffsetY = o.dy ?? 0;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  trace(ctx, -far);
  ctx.fill(o.evenodd ? "evenodd" : "nonzero");
  ctx.restore();
}

export function rectPath(c: Ctx, x: number, y: number, w: number, h: number, dx = 0): void {
  c.rect(x + dx, y, w, h);
}

export function roundRectPath(c: Ctx, x: number, y: number, w: number, h: number, r: number, dx = 0): void {
  c.roundRect(x + dx, y, w, h, r);
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The largest box of the given aspect (w/h) that fits inside `inside`, centred ("contain": never crops or stretches). */
export function containBox(aspect: number, inside: Box): Box {
  let w = inside.w;
  let h = w / aspect;
  if (h > inside.h) {
    h = inside.h;
    w = h * aspect;
  }
  return { x: inside.x + (inside.w - w) / 2, y: inside.y + (inside.h - h) / 2, w, h };
}

export async function canvasToJpeg(c: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("Your browser could not save the picture.");
  return blob;
}
