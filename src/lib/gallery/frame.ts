/**
 * The one reusable poster frame: a slim frame with mitred corners and the artwork filling it edge to edge. There
 * is no mat and no white margin: the frame is sized to the artwork's own proportions, so the picture runs right up
 * to the frame on all four sides and is never cropped, stretched or repainted.
 *
 * Every poster gets the same frame: the same bar width (relative to the short side), profile, finish and lighting.
 * Light comes from the top left everywhere in the gallery; chamfers and shadows all follow it.
 */
import { castShadow, containBox, context, grain, hex, makeCanvas, mix, type Box, type Ctx } from "./kit";

export type FrameColor = "black" | "white" | "oak";

const FRAME_COLORS: Record<FrameColor, string> = { black: "#1c1c1f", white: "#efede8", oak: "#b88d5a" };

/** The measurements of a frame, as fractions of its SHORT outer side. */
export const FRAME_METRICS = {
  bar: 0.05,
} as const;

/** The outer size of a frame around artwork of the given proportions, whose SHORT outer side is `short` px. */
export function frameSize(artAspect: number, short: number): { w: number; h: number } {
  const bar = FRAME_METRICS.bar * short;
  const innerShort = short - 2 * bar;
  return artAspect >= 1
    ? { w: innerShort * artAspect + 2 * bar, h: short }
    : { w: short, h: innerShort / artAspect + 2 * bar };
}

/** The largest frame around artwork of the given proportions that fits inside maxW × maxH. */
export function frameFit(artAspect: number, maxW: number, maxH: number): { w: number; h: number } {
  const unit = frameSize(artAspect, 1);
  const k = Math.min(maxW / unit.w, maxH / unit.h);
  return { w: unit.w * k, h: unit.h * k };
}

export interface FrameLayout {
  outer: Box;
  /** The space inside the frame bars. The artwork fills it completely. */
  inner: Box;
  /** Where the artwork is drawn (equal to `inner` for a frame made with `frameSize`). */
  window: Box;
  bar: number;
}

export function frameLayout(outer: Box, artAspect: number): FrameLayout {
  const bar = FRAME_METRICS.bar * Math.min(outer.w, outer.h);
  const inner: Box = { x: outer.x + bar, y: outer.y + bar, w: outer.w - 2 * bar, h: outer.h - 2 * bar };
  return { outer, inner, window: containBox(artAspect, inner), bar };
}

function poly(ctx: Ctx, pts: Array<[number, number]>) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

export interface FrameOptions {
  color?: FrameColor;
  /** Faint reflection on the glass. */
  glass?: boolean;
  /** Seed for the paper and frame grain. */
  seed?: number;
}

/**
 * Draws the whole framed poster into `outer` (make it with `frameSize`). `art` is drawn once, whole, filling the
 * frame. Returns the layout so a scene can add its own shadow and light around it.
 */
export function drawFramedPoster(ctx: Ctx, art: HTMLCanvasElement, outer: Box, options: FrameOptions = {}): FrameLayout {
  const L = frameLayout(outer, art.width / art.height);
  const { inner, window: win } = L;
  const base = FRAME_COLORS[options.color ?? "black"];
  const hi = mix(base, "#ffffff", options.color === "white" ? 0.0 : 0.2);
  const lo = mix(base, "#000000", options.color === "white" ? 0.16 : 0.5);
  const O = outer;
  const W = Math.min(outer.w, outer.h);
  const seed = options.seed ?? 5;

  // --- the artwork, whole, filling the frame -----------------------------------------------------------------------
  ctx.save();
  ctx.beginPath();
  ctx.rect(win.x, win.y, win.w, win.h);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(art, win.x, win.y, win.w, win.h);
  // the frame's lip is raised above the paper: a soft shadow along its top and left edges
  castShadow(
    ctx,
    (c, dx) => {
      c.rect(O.x - W + dx, O.y - W, O.w + 2 * W, O.h + 2 * W);
      c.rect(inner.x + dx, inner.y, inner.w, inner.h);
    },
    { blur: W * 0.012, alpha: 0.5, dx: W * 0.004, dy: W * 0.007, evenodd: true },
  );
  ctx.restore();

  // --- glass: a very faint diagonal sheen (kept low, so the artwork's own colours stay true) ----------------------
  if (options.glass !== false) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(inner.x, inner.y, inner.w, inner.h);
    ctx.clip();
    const sheen = ctx.createLinearGradient(inner.x, inner.y, inner.x + inner.w * 0.9, inner.y + inner.h * 0.9);
    sheen.addColorStop(0, "rgba(255,255,255,0.075)");
    sheen.addColorStop(0.32, "rgba(255,255,255,0.0)");
    sheen.addColorStop(0.46, "rgba(255,255,255,0.045)");
    sheen.addColorStop(0.58, "rgba(255,255,255,0.0)");
    sheen.addColorStop(1, "rgba(255,255,255,0.02)");
    ctx.fillStyle = sheen;
    ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
    ctx.restore();
  }

  // --- the frame: four mitred bars with a lit and a shaded chamfer each --------------------------------------------
  const ox0 = O.x, oy0 = O.y, ox1 = O.x + O.w, oy1 = O.y + O.h;
  const ix0 = inner.x, iy0 = inner.y, ix1 = inner.x + inner.w, iy1 = inner.y + inner.h;
  const band = (ctx2: Ctx, g: CanvasGradient, a: string, b: string, c: string) => {
    g.addColorStop(0, a);
    g.addColorStop(0.2, a);
    g.addColorStop(0.2, b);
    g.addColorStop(0.78, b);
    g.addColorStop(0.78, c);
    g.addColorStop(1, c);
    ctx2.fillStyle = g;
  };
  const bars: Array<{ pts: Array<[number, number]>; grad: CanvasGradient; colors: [string, string, string] }> = [
    { pts: [[ox0, oy0], [ox1, oy0], [ix1, iy0], [ix0, iy0]], grad: ctx.createLinearGradient(0, oy0, 0, iy0), colors: [hi, base, lo] }, // top
    { pts: [[ox0, oy0], [ix0, iy0], [ix0, iy1], [ox0, oy1]], grad: ctx.createLinearGradient(ox0, 0, ix0, 0), colors: [hi, base, lo] }, // left
    { pts: [[ox0, oy1], [ix0, iy1], [ix1, iy1], [ox1, oy1]], grad: ctx.createLinearGradient(0, oy1, 0, iy1), colors: [lo, base, hi] }, // bottom
    { pts: [[ox1, oy0], [ox1, oy1], [ix1, iy1], [ix1, iy0]], grad: ctx.createLinearGradient(ox1, 0, ix1, 0), colors: [lo, base, hi] }, // right
  ];
  for (const bar2 of bars) {
    ctx.save();
    poly(ctx, bar2.pts);
    ctx.clip();
    band(ctx, bar2.grad, bar2.colors[0], bar2.colors[1], bar2.colors[2]);
    ctx.fillRect(ox0 - 2, oy0 - 2, O.w + 4, O.h + 4);
    ctx.restore();
  }
  // mitre joints
  ctx.save();
  ctx.lineWidth = Math.max(1, W * 0.0012);
  for (const [ax, ay, bx, by] of [[ox0, oy0, ix0, iy0], [ox1, oy0, ix1, iy0], [ox0, oy1, ix0, iy1], [ox1, oy1, ix1, iy1]]) {
    ctx.strokeStyle = "rgba(0,0,0,0.38)";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.07)";
    ctx.beginPath();
    ctx.moveTo(ax + W * 0.0012, ay);
    ctx.lineTo(bx + W * 0.0012, by);
    ctx.stroke();
  }
  // a thin lit edge on the outermost top and left, a dark one on the bottom and right
  ctx.lineWidth = Math.max(1, W * 0.0014);
  ctx.strokeStyle = hex(mix(hi, "#ffffff", 0.35), 0.5);
  ctx.beginPath();
  ctx.moveTo(ox0, oy1);
  ctx.lineTo(ox0, oy0);
  ctx.lineTo(ox1, oy0);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.moveTo(ox1, oy0);
  ctx.lineTo(ox1, oy1);
  ctx.lineTo(ox0, oy1);
  ctx.stroke();
  ctx.restore();

  // paper and frame grain, kept very fine
  // (only the part of the frame that is on the canvas gets grain: a close-up frame is far bigger than the picture)
  const vx0 = Math.max(0, Math.floor(O.x)), vy0 = Math.max(0, Math.floor(O.y));
  const vx1 = Math.min(ctx.canvas.width, Math.ceil(O.x + O.w)), vy1 = Math.min(ctx.canvas.height, Math.ceil(O.y + O.h));
  if (vx1 > vx0 && vy1 > vy0) {
    const g = makeCanvas(vx1 - vx0, vy1 - vy0);
    grain(context(g), g.width, g.height, 0.05, seed, 1);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.drawImage(g, vx0, vy0);
    ctx.restore();
  }

  return L;
}

/** Where the light falls: a soft shadow behind a frame hung flat on a wall (offset away from the light). */
export function wallShadow(ctx: Ctx, outer: Box, strength = 1): void {
  const W = Math.min(outer.w, outer.h);
  // the wide, soft shadow
  castShadow(ctx, (c, dx) => c.rect(outer.x + dx, outer.y, outer.w, outer.h), { blur: W * 0.05, alpha: 0.22 * strength, dx: W * 0.012, dy: W * 0.028 });
  // the tight contact shadow, where the frame touches the wall
  castShadow(ctx, (c, dx) => c.rect(outer.x + dx, outer.y, outer.w, outer.h), { blur: W * 0.007, alpha: 0.32 * strength, dx: W * 0.003, dy: W * 0.006 });
}

