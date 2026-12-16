/**
 * The compositor: draws the customer's photo, then each artwork on top of it so
 * that it looks like it belongs in the room. Browser only (uses canvas).
 *
 * For every item, in order:
 *   1. WARP    the artwork into its quad with the correct perspective (a mesh of
 *              small affine triangles that follow the exact projective mapping),
 *              pre-shrunk with a mip chain so downscaling never aliases;
 *   2. LIGHT   multiply it by a map of the room's brightness and colour, taken from
 *              the photo, so it is dimmer where the room is dim and warm under warm light;
 *   3. FINISH  add a hint of the photo's grain, a very slight paper black-lift and
 *              the softness of a real camera;
 *   4. SHADOW  cast a tight contact shadow plus a soft ambient one, away from the
 *              estimated light, following the artwork's own outline (so die-cut
 *              stickers get shaped shadows).
 */

import { affineFromTriangles, applyHomography, lerp, quadArea, quadBounds, solveHomography, unitQuad, type Point, type Quad } from "./geometry";
import { buildLightmap, shadowDirection, smoothstep, type LightGrid } from "./lighting";

export type Drawable = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface RenderItem {
  quad: Quad;
  image: Drawable;
  type: "poster" | "sticker";
}

export interface RenderSettings {
  /** 0–1 */
  lighting: number;
  /** 0–1 */
  shadow: number;
  /** 0–1 */
  realism: number;
  /** Direction toward the light, degrees. */
  lightAngleDeg: number;
}

export interface RenderInput {
  photo: Drawable;
  photoWidth: number;
  photoHeight: number;
  items: RenderItem[];
  settings: RenderSettings;
  /** Blurred light grid of the photo (see lighting.ts), if available. */
  lightGrid: LightGrid | null;
}

export interface RenderOptions {
  /** Output pixels per photo pixel. */
  scale: number;
  /** "draft" is for dragging; "final" is for what the customer saves. */
  quality: "draft" | "final";
}

const sizeOf = (d: Drawable) => ({
  width: "naturalWidth" in d && d.naturalWidth ? d.naturalWidth : (d as HTMLCanvasElement | ImageBitmap).width,
  height: "naturalHeight" in d && d.naturalHeight ? d.naturalHeight : (d as HTMLCanvasElement | ImageBitmap).height,
});

// ---------------------------------------------------------------------------
// Scratch canvases (reused between frames)
// ---------------------------------------------------------------------------

const scratch: Record<string, HTMLCanvasElement> = {};

function scratchCanvas(name: string, width: number, height: number): CanvasRenderingContext2D {
  let c = scratch[name];
  if (!c) c = scratch[name] = document.createElement("canvas");
  if (c.width !== width || c.height !== height) {
    c.width = width;
    c.height = height;
  }
  const ctx = c.getContext("2d", { willReadFrequently: false })!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

let noiseTile: HTMLCanvasElement | null = null;
/** 256² mid-grey noise tile (neutral under soft-light), deterministic so exports are repeatable. */
function grainTile(): HTMLCanvasElement {
  if (noiseTile) return noiseTile;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const image = ctx.createImageData(256, 256);
  let s = 0x9e3779b9;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 128 + (rand() + rand() + rand() - 1.5) * 90; // roughly gaussian
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return (noiseTile = c);
}

// ---------------------------------------------------------------------------
// Texture mip chain
// ---------------------------------------------------------------------------

interface Texture {
  source: Drawable;
  width: number;
  height: number;
}

const mips = new WeakMap<object, Texture[]>();

function halve(t: Texture): Texture {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(t.width / 2));
  c.height = Math.max(1, Math.ceil(t.height / 2));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(t.source, 0, 0, c.width, c.height);
  return { source: c, width: c.width, height: c.height };
}

/** The smallest mip level that is still at least `destWidth` wide. */
function textureFor(image: Drawable, destWidth: number): Texture {
  const { width, height } = sizeOf(image);
  const base: Texture = { source: image, width, height };
  let chain = mips.get(image);
  if (!chain) mips.set(image, (chain = []));
  let level = base;
  for (let i = 0; i < 8; i++) {
    if (level.width / 2 < destWidth || level.width <= 8) break;
    if (!chain[i]) chain[i] = halve(level);
    level = chain[i];
  }
  return level;
}

// ---------------------------------------------------------------------------
// Perspective warp
// ---------------------------------------------------------------------------

/** How far (canvas px) each mesh triangle overlaps its neighbours. */
const SEAM_GROW = 0.8;

/**
 * Pushes every edge of a triangle outward by `d` pixels (corners are mitred, with a cap so a sliver
 * can't spike). Used so that neighbouring triangles of the warp mesh overlap by a hair: two anti-aliased
 * edges that merely touch would each be half transparent and leave a faint seam of the wall showing through.
 */
export function growTriangle(tri: readonly [Point, Point, Point], d: number): Point[] {
  const [a, b, c] = tri;
  const area2 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (Math.abs(area2) < 1e-9 || d <= 0) return [a, b, c];
  const s = area2 > 0 ? 1 : -1;
  const normal = (p: Point, q: Point): Point => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: (s * dy) / len, y: (-s * dx) / len };
  };
  return tri.map((p, i) => {
    const prev = tri[(i + 2) % 3];
    const next = tri[(i + 1) % 3];
    const n1 = normal(prev, p);
    const n2 = normal(p, next);
    const k = 1 + n1.x * n2.x + n1.y * n2.y;
    let mx = ((n1.x + n2.x) / Math.max(k, 1e-6)) * d;
    let my = ((n1.y + n2.y) / Math.max(k, 1e-6)) * d;
    const len = Math.hypot(mx, my);
    if (len > d * 3) {
      mx = (mx / len) * d * 3;
      my = (my / len) * d * 3;
    }
    return { x: p.x + mx, y: p.y + my };
  });
}

function drawTriangle(ctx: CanvasRenderingContext2D, tex: Texture, src: [Point, Point, Point], dst: [Point, Point, Point], grow: number) {
  const t = affineFromTriangles(src, dst);
  if (!t) return;
  ctx.save();
  ctx.beginPath();
  growTriangle(dst, grow).forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.transform(t[0], t[1], t[2], t[3], t[4], t[5]);
  // Only touch the part of the texture this triangle uses.
  const x0 = Math.max(0, Math.floor(Math.min(src[0].x, src[1].x, src[2].x)) - 1);
  const y0 = Math.max(0, Math.floor(Math.min(src[0].y, src[1].y, src[2].y)) - 1);
  const x1 = Math.min(tex.width, Math.ceil(Math.max(src[0].x, src[1].x, src[2].x)) + 1);
  const y1 = Math.min(tex.height, Math.ceil(Math.max(src[0].y, src[1].y, src[2].y)) + 1);
  if (x1 > x0 && y1 > y0) ctx.drawImage(tex.source, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}

/** Draws `tex` so its corners land on `quad`, with true perspective. */
export function drawWarped(ctx: CanvasRenderingContext2D, tex: Texture, quad: Quad, divisions: number): void {
  const h = solveHomography(unitQuad(), quad);
  if (!h) return;
  const n = divisions;
  const grid: Point[] = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) grid.push(applyHomography(h, { x: j / n, y: i / n }));
  const at = (i: number, j: number) => grid[i * (n + 1) + j];
  const U = (j: number) => (j / n) * tex.width;
  const V = (i: number) => (i / n) * tex.height;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      drawTriangle(ctx, tex, [{ x: U(j), y: V(i) }, { x: U(j + 1), y: V(i) }, { x: U(j), y: V(i + 1) }], [at(i, j), at(i, j + 1), at(i + 1, j)], SEAM_GROW);
      drawTriangle(ctx, tex, [{ x: U(j + 1), y: V(i) }, { x: U(j + 1), y: V(i + 1) }, { x: U(j), y: V(i + 1) }], [at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], SEAM_GROW);
    }
  }
}

// ---------------------------------------------------------------------------
// One item
// ---------------------------------------------------------------------------

const FAR = 20000; // draws a shadow without its caster by parking the caster far off-canvas

function castShadow(main: CanvasRenderingContext2D, layer: HTMLCanvasElement, x: number, y: number, dx: number, dy: number, blur: number, alpha: number) {
  if (alpha < 0.004) return;
  main.save();
  main.shadowColor = `rgba(20,15,10,${alpha.toFixed(3)})`;
  main.shadowBlur = Math.max(1, blur);
  main.shadowOffsetX = dx + FAR;
  main.shadowOffsetY = dy;
  main.drawImage(layer, x - FAR, y);
  main.restore();
}

function drawItem(main: CanvasRenderingContext2D, input: RenderInput, item: RenderItem, canvasW: number, canvasH: number, { scale, quality }: RenderOptions) {
  const final = quality === "final";
  const q = item.quad.map((p) => ({ x: p.x * scale, y: p.y * scale })) as Quad;
  const area = quadArea(q);
  if (area < 4) return;
  const size = Math.sqrt(area);

  const pad = Math.ceil(size * (final ? 0.1 : 0.06) + 6);
  const box = quadBounds(q);
  const x0 = Math.max(0, Math.floor(box.x - pad));
  const y0 = Math.max(0, Math.floor(box.y - pad));
  const x1 = Math.min(canvasW, Math.ceil(box.x + box.width + pad));
  const y1 = Math.min(canvasH, Math.ceil(box.y + box.height + pad));
  const lw = x1 - x0;
  const lh = y1 - y0;
  if (lw < 2 || lh < 2) return;

  const { settings } = input;
  const local = q.map((p) => ({ x: p.x - x0, y: p.y - y0 })) as Quad;
  const longest = Math.max(Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y), Math.hypot(q[2].x - q[3].x, q[2].y - q[3].y), Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y), Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y));

  // 1. WARP ---------------------------------------------------------------
  const lctx = scratchCanvas("layer", lw, lh);
  drawWarped(lctx, textureFor(item.image, longest), local, final ? 18 : 8);
  const layer = scratch.layer;

  // 2. LIGHT + 3. FINISH (colour work is done with the alpha parked aside) ----
  let brightness = 0.6;
  const wantLight = settings.lighting > 0.001 && input.lightGrid;
  // Grain is a property of the photo's own pixels: shrink the photo for a small screen and it averages away,
  // so only draw it when the picture is being shown (or saved) near its real resolution.
  const wantGrain = final && settings.realism > 0.001 && scale >= 0.5;
  if (wantLight || wantGrain) {
    const actx = scratchCanvas("alpha", lw, lh);
    actx.drawImage(layer, 0, 0);

    lctx.save();
    if (wantLight) {
      const grid = input.lightGrid!;
      const map = buildLightmap(grid, item.quad, { width: input.photoWidth, height: input.photoHeight }, settings.lighting);
      brightness = map.brightness;
      const mctx = scratchCanvas("lightmap", map.width, map.height);
      mctx.putImageData(new ImageData(map.rgba, map.width, map.height), 0, 0);
      const gx = (x0 / scale / input.photoWidth) * map.width;
      const gy = (y0 / scale / input.photoHeight) * map.height;
      const gw = (lw / scale / input.photoWidth) * map.width;
      const gh = (lh / scale / input.photoHeight) * map.height;
      lctx.globalCompositeOperation = "multiply";
      lctx.drawImage(scratch.lightmap, gx, gy, gw, gh, 0, 0, lw, lh);
    }
    if (wantGrain) {
      lctx.globalCompositeOperation = "soft-light";
      lctx.globalAlpha = 0.55 * settings.realism * Math.min(1, scale);
      lctx.fillStyle = lctx.createPattern(grainTile(), "repeat")!;
      lctx.fillRect(0, 0, lw, lh);
    }
    lctx.globalAlpha = 1;
    lctx.globalCompositeOperation = "destination-in"; // give back the artwork's own outline
    lctx.drawImage(scratch.alpha, 0, 0);
    if (final && settings.realism > 0.001) {
      // Printed black is never quite black: a faint warm lift, only on the artwork's pixels.
      lctx.globalCompositeOperation = "source-atop";
      lctx.fillStyle = `rgba(62,56,50,${(0.05 * settings.realism).toFixed(3)})`;
      lctx.fillRect(0, 0, lw, lh);
    }
    lctx.restore();
  }

  // 4. SHADOW ---------------------------------------------------------------
  if (settings.shadow > 0.001) {
    const dir = shadowDirection(settings.lightAngleDeg);
    const s = settings.shadow * lerp(0.55, 1, smoothstep(0.1, 0.6, brightness));
    const poster = item.type === "poster";
    const D = size;
    const shadows = poster
      ? [
          { off: 0.02, blur: 0.045, alpha: 0.3, drop: 0.006 }, // soft, ambient
          { off: 0.004, blur: 0.009, alpha: 0.42, drop: 0.002 }, // tight, where it meets the wall
        ]
      : [
          { off: 0.012, blur: 0.022, alpha: 0.1, drop: 0.002 },
          { off: 0.003, blur: 0.007, alpha: 0.34, drop: 0.001 },
        ];
    for (const sh of final ? shadows : shadows.slice(-1)) {
      castShadow(main, layer, x0, y0, dir.x * sh.off * D, dir.y * sh.off * D + sh.drop * D, sh.blur * D, sh.alpha * s);
    }
  }

  // Compose ------------------------------------------------------------------
  main.save();
  if (final && settings.realism > 0.001 && "filter" in main) {
    // A real lens never renders a print as crisply as a screen does. The softness is about half a
    // pixel of the original photo, so it shrinks together with the picture on a small screen.
    const blur = (0.25 + 0.55 * settings.realism) * Math.min(1, scale);
    if (blur >= 0.12) main.filter = `blur(${blur.toFixed(2)}px)`;
  }
  main.drawImage(layer, x0, y0);
  main.restore();
}

export function renderScene(ctx: CanvasRenderingContext2D, input: RenderInput, options: RenderOptions): void {
  const w = Math.max(1, Math.round(input.photoWidth * options.scale));
  const h = Math.max(1, Math.round(input.photoHeight * options.scale));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(input.photo, 0, 0, w, h);
  for (const item of input.items) drawItem(ctx, input, item, w, h, options);
  ctx.restore();
}

/** Renders the finished picture at full quality, optionally limited to `maxEdge` px, as a blob. */
export async function renderToBlob(
  input: RenderInput,
  { maxEdge = 4096, type = "image/jpeg", quality = 0.92 }: { maxEdge?: number; type?: "image/jpeg" | "image/png" | "image/webp"; quality?: number } = {},
): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(input.photoWidth, input.photoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(input.photoWidth * scale));
  canvas.height = Math.max(1, Math.round(input.photoHeight * scale));
  const ctx = canvas.getContext("2d")!;
  renderScene(ctx, input, { scale, quality: "final" });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob) throw new Error("Your browser could not save the picture. Try a smaller photo.");
  return blob;
}
