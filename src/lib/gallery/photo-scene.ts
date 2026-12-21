/**
 * Places a product's framed poster into a REAL photograph, in perspective, so it looks hung (or leaned) in that
 * room: it is warped to the four corners the administrator marked, it throws a shadow on the wall, and it takes the
 * photo's own brightness, colour and grain. The poster's picture itself is only ever drawn whole and unaltered.
 * Deterministic: no randomness other than the seed.
 */
import { drawFramedPoster, frameFit, type FrameColor } from "./frame";
import { castShadow, clamp, context, grain, makeCanvas, type Ctx } from "./kit";
import { applyHomography, homography, quadAspect, SCENE_SIZE, type Pt, type SceneSpec } from "./scenes";

export interface PhotoSceneInput {
  /** The scene photograph, SCENE_SIZE (1600×2000). */
  photo: CanvasImageSource;
  spec: Pick<SceneSpec, "corners" | "shadow">;
  /** The poster's picture, whole. */
  art: HTMLCanvasElement;
  frameColor?: FrameColor;
  seed: number;
}

const GRID = 24;

/** Draws `src` into the quad `dest` (clockwise from the top left of `src`'s rectangle) one small triangle at a time. */
function warp(ctx: Ctx, src: HTMLCanvasElement, map: (u: number, v: number) => Pt): void {
  const sw = src.width, sh = src.height;
  const tri = (s0: [number, number], s1: [number, number], s2: [number, number]) => {
    const d0 = map(...s0), d1 = map(...s1), d2 = map(...s2);
    // grow the triangle slightly so neighbours overlap and no hairline shows between them
    const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3;
    const grow = (p: Pt): Pt => {
      const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1;
      return { x: p.x + (dx / l) * 0.7, y: p.y + (dy / l) * 0.7 };
    };
    const g0 = grow(d0), g1 = grow(d1), g2 = grow(d2);
    // the affine map from the source triangle to the destination triangle
    const [x0, y0] = s0, [x1, y1] = s1, [x2, y2] = s2;
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (!det) return;
    const a = ((d1.x - d0.x) * (y2 - y0) - (d2.x - d0.x) * (y1 - y0)) / det;
    const c = ((d2.x - d0.x) * (x1 - x0) - (d1.x - d0.x) * (x2 - x0)) / det;
    const b = ((d1.y - d0.y) * (y2 - y0) - (d2.y - d0.y) * (y1 - y0)) / det;
    const d = ((d2.y - d0.y) * (x1 - x0) - (d1.y - d0.y) * (x2 - x0)) / det;
    const e = d0.x - a * x0 - c * y0;
    const f = d0.y - b * x0 - d * y0;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(g0.x, g0.y);
    ctx.lineTo(g1.x, g1.y);
    ctx.lineTo(g2.x, g2.y);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(src, 0, 0, sw, sh);
    ctx.restore();
  };
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const u0 = (i / GRID) * sw, u1 = ((i + 1) / GRID) * sw, v0 = (j / GRID) * sh, v1 = ((j + 1) / GRID) * sh;
      tri([u0, v0], [u1, v0], [u1, v1]);
      tri([u0, v0], [u1, v1], [u0, v1]);
    }
  }
}

/** Average colour of the wall just around the marked spot, as the light the poster should sit in. */
function surroundings(ctx: Ctx, q: Pt[]): { r: number; g: number; b: number; lum: number } {
  const { width: W, height: H } = SCENE_SIZE;
  const cx = q.reduce((s, p) => s + p.x, 0) / 4, cy = q.reduce((s, p) => s + p.y, 0) / 4;
  let r = 0, g = 0, b = 0, n = 0;
  for (const p of q) {
    for (const k of [1.18, 1.35]) {
      const x = Math.round(clamp(cx + (p.x - cx) * k, 2, W - 3)), y = Math.round(clamp(cy + (p.y - cy) * k, 2, H - 3));
      const px = ctx.getImageData(x - 2, y - 2, 5, 5).data;
      for (let i = 0; i < px.length; i += 4) {
        r += px[i]; g += px[i + 1]; b += px[i + 2]; n++;
      }
    }
  }
  r /= n; g /= n; b /= n;
  return { r, g, b, lum: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 };
}

export function renderPhotoScene(input: PhotoSceneInput): HTMLCanvasElement {
  const { width: W, height: H } = SCENE_SIZE;
  const canvas = makeCanvas(W, H);
  const ctx = context(canvas);
  ctx.drawImage(input.photo, 0, 0, W, H);

  const q = input.spec.corners.map((p) => ({ x: p.x * W, y: p.y * H }));
  const light = surroundings(ctx, q);

  // The marked spot is a flat rectangle `refW × refH` in the room; the frame (any shape) sits centred inside it.
  const refH = 1000;
  const refW = quadAspect(input.spec.corners) * refH;
  const frame = frameFit(input.art.width / input.art.height, refW, refH);
  const ox = (refW - frame.w) / 2, oy = (refH - frame.h) / 2;
  const H3 = homography(refW, refH, q as [Pt, Pt, Pt, Pt]);
  const toPhoto = (x: number, y: number) => applyHomography(H3, ox + x, oy + y);
  const outline = [toPhoto(0, 0), toPhoto(frame.w, 0), toPhoto(frame.w, frame.h), toPhoto(0, frame.h)];
  const frameWidthPx = Math.hypot(outline[1].x - outline[0].x, outline[1].y - outline[0].y);

  // shadow on the wall: wide and soft, plus a tight one where the frame meets the wall
  const side = input.spec.shadow === "left" ? -1 : input.spec.shadow === "right" ? 1 : 0;
  const trace = (c: Ctx, dx: number) => {
    c.moveTo(outline[0].x + dx, outline[0].y);
    for (let i = 1; i < 4; i++) c.lineTo(outline[i].x + dx, outline[i].y);
    c.closePath();
  };
  const dark = clamp(1.15 - light.lum * 0.7, 0.55, 1);
  castShadow(ctx, trace, { blur: frameWidthPx * 0.05, alpha: 0.3 * dark, dx: side * frameWidthPx * 0.014, dy: frameWidthPx * 0.03 });
  castShadow(ctx, trace, { blur: frameWidthPx * 0.008, alpha: 0.38 * dark, dx: side * frameWidthPx * 0.004, dy: frameWidthPx * 0.007 });

  // the framed poster, drawn flat at high resolution, then warped into the photo
  const scale = Math.max(1, (frameWidthPx * 1.7) / frame.w);
  const flat = makeCanvas(Math.round(frame.w * scale), Math.round(frame.h * scale));
  drawFramedPoster(context(flat), input.art, { x: 0, y: 0, w: flat.width, h: flat.height }, { color: input.frameColor, seed: input.seed });

  const layer = makeCanvas(W, H);
  const lctx = context(layer);
  warp(lctx, flat, (u, v) => toPhoto((u / flat.width) * frame.w, (v / flat.height) * frame.h));

  // take on the room's light, colour and grain, so the poster belongs to the photograph
  lctx.globalCompositeOperation = "source-atop";
  lctx.fillStyle = `rgba(${Math.round(light.r)},${Math.round(light.g)},${Math.round(light.b)},0.08)`;
  lctx.fillRect(0, 0, W, H);
  const dim = clamp((0.6 - light.lum) * 0.55, 0, 0.3);
  if (dim > 0) {
    lctx.fillStyle = `rgba(0,0,0,${dim})`;
    lctx.fillRect(0, 0, W, H);
  }
  lctx.globalAlpha = 0.5;
  grain(lctx, W, H, 0.06, input.seed ^ 0x51ed, 1);
  lctx.globalAlpha = 1;
  lctx.globalCompositeOperation = "source-over";

  ctx.save();
  ctx.filter = "blur(0.5px)"; // photographs are never razor sharp
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
  return canvas;
}
