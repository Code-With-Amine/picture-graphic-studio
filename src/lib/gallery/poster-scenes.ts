/**
 * The two studio poster pictures: the framed poster on its own, and a close-up of the print. (The pictures of the
 * poster in a room are made from real photographs: see photo-scene.ts.) Both draw the SAME artwork through the same
 * frame (frame.ts). Deterministic: the close-up corner is chosen from the artwork, never at random.
 */
import { drawFramedPoster, frameFit, frameSize, wallShadow, type FrameColor } from "./frame";
import { context, grain, makeCanvas, type Box, type Ctx } from "./kit";

type Corner = "tl" | "tr" | "bl" | "br";

export const GALLERY_W = 1600;
export const GALLERY_H = 2000;

export interface PosterSceneInput {
  /** The artwork, whole. Never modified. */
  art: HTMLCanvasElement;
  /** Picks the palette and the close-up corner; the same artwork always gets the same pictures. */
  seed: number;
  frameColor?: FrameColor;
}

function newScene(): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = makeCanvas(GALLERY_W, GALLERY_H);
  return { canvas, ctx: context(canvas) };
}

function vignette(ctx: Ctx, strength = 0.16): void {
  const g = ctx.createRadialGradient(GALLERY_W / 2, GALLERY_H * 0.46, GALLERY_H * 0.35, GALLERY_W / 2, GALLERY_H * 0.46, GALLERY_H * 0.82);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(20,14,8,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);
}

// --- 1. the framed poster on its own ---------------------------------------------------------------------------------

export function renderPosterFrame(input: PosterSceneInput): HTMLCanvasElement {
  const { canvas, ctx } = newScene();
  const bg = ctx.createRadialGradient(GALLERY_W * 0.4, GALLERY_H * 0.3, 80, GALLERY_W / 2, GALLERY_H / 2, GALLERY_H * 0.85);
  bg.addColorStop(0, "#fbfaf8");
  bg.addColorStop(0.6, "#efede9");
  bg.addColorStop(1, "#dedbd5");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);

  const aspect = input.art.width / input.art.height;
  const fs = frameFit(aspect, 1300, 1620);
  const outer: Box = { x: (GALLERY_W - fs.w) / 2, y: (GALLERY_H - fs.h) / 2 - 10, w: fs.w, h: fs.h };
  wallShadow(ctx, outer, 1);
  drawFramedPoster(ctx, input.art, outer, { color: input.frameColor, seed: input.seed });
  vignette(ctx, 0.1);
  grain(ctx, GALLERY_W, GALLERY_H, 0.03, input.seed ^ 0x1234);
  return canvas;
}

/** The corner of the artwork with the most detail, so the close-up shows linework and texture rather than empty sky. */
export function busiestCorner(art: HTMLCanvasElement): Corner {
  const S = 96;
  const c = makeCanvas(S, S);
  const cx = context(c);
  cx.drawImage(art, 0, 0, S, S);
  const px = cx.getImageData(0, 0, S, S).data;
  const lum = (x: number, y: number) => {
    const i = (y * S + x) * 4;
    return 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  };
  const energy = (x0: number, y0: number) => {
    let e = 0;
    for (let y = y0; y < y0 + S / 2 - 1; y++) for (let x = x0; x < x0 + S / 2 - 1; x++) e += Math.abs(lum(x, y) - lum(x + 1, y)) + Math.abs(lum(x, y) - lum(x, y + 1));
    return e;
  };
  const scores: Array<[Corner, number]> = [["tl", energy(0, 0)], ["tr", energy(S / 2, 0)], ["bl", energy(0, S / 2)], ["br", energy(S / 2, S / 2)]];
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][0];
}

export function renderPosterDetail(input: PosterSceneInput): HTMLCanvasElement {
  const { canvas, ctx } = newScene();
  const wall = ctx.createLinearGradient(0, 0, GALLERY_W, GALLERY_H);
  wall.addColorStop(0, "#f3f1ec");
  wall.addColorStop(1, "#dedad2");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);
  grain(ctx, GALLERY_W, GALLERY_H, 0.04, input.seed + 5, 2);

  const corner = busiestCorner(input.art);
  const fsz = frameSize(input.art.width / input.art.height, 2600);
  const W = fsz.w;
  const H = fsz.h;
  const mx = 170, my = 230;
  const outer: Box = {
    x: corner === "tl" || corner === "bl" ? mx : GALLERY_W - mx - W,
    y: corner === "tl" || corner === "tr" ? my : GALLERY_H - my - H,
    w: W,
    h: H,
  };
  wallShadow(ctx, outer, 1.1);
  drawFramedPoster(ctx, input.art, outer, { color: input.frameColor, seed: input.seed });
  vignette(ctx, 0.12);
  return canvas;
}
