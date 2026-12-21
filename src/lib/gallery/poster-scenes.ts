/**
 * The four poster pictures: the framed poster on its own, hanging on a wall, a close-up of the print, and a
 * styled room. Every one draws the SAME artwork through the same frame (frame.ts); only the surroundings change.
 * Deterministic: the palette is chosen from a hash of the artwork, never at random.
 */
import { drawFramedPoster, frameFit, frameSize, wallShadow, type FrameColor } from "./frame";
import { castShadow, context, grain, hex, makeCanvas, mix, rng, type Box, type Ctx } from "./kit";
import { books, candle, driedStems, groundShadow, mug, pottedPlant, trailingPlant, vase } from "./props";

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

/** A flat light shaft across a wall (window light), blurred, as if from a window outside the picture on the left. */
function windowLight(ctx: Ctx, bands: Array<[number, number]>, alpha: number, tilt = 0.32): void {
  ctx.save();
  ctx.filter = "blur(34px)";
  ctx.globalCompositeOperation = "screen";
  for (const [x, w] of bands) {
    ctx.fillStyle = `rgba(255,244,222,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(x, -60);
    ctx.lineTo(x + w, -60);
    ctx.lineTo(x + w - GALLERY_H * tilt, GALLERY_H);
    ctx.lineTo(x - GALLERY_H * tilt, GALLERY_H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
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

// --- 2. on a living-room wall ------------------------------------------------------------------------------------------

interface Room {
  wall: string;
  wallDeep: string;
  wood: string;
  woodDeep: string;
  floor: string;
  vase: string;
  stems: string;
  books: string[];
  accent: string;
}

const ROOMS: Room[] = [
  { wall: "#e9e2d6", wallDeep: "#d6cdbd", wood: "#8a5a3b", woodDeep: "#5f3b26", floor: "#c9a47a", vase: "#c9835f", stems: "#dccba5", books: ["#37495a", "#e7dfcf", "#9a5d46"], accent: "#b86f4e" },
  { wall: "#dfe4da", wallDeep: "#c6cfbf", wood: "#b88b5c", woodDeep: "#8a6339", floor: "#d6bb94", vase: "#f0ebe0", stems: "#cdbd96", books: ["#4a5b4e", "#ece5d6", "#c08565"], accent: "#a65f43" },
  { wall: "#ebe3dc", wallDeep: "#dccfc4", wood: "#6d4a37", woodDeep: "#47301f", floor: "#bf9a74", vase: "#3f4f5c", stems: "#e3d3b0", books: ["#c3825f", "#2f3e4c", "#ddd5c4"], accent: "#c07a55" },
];

function woodPanel(ctx: Ctx, x: number, y: number, w: number, h: number, light: string, dark: string, seed: number): void {
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  const r = rng(seed);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (let i = 0; i < 70; i++) {
    const yy = y + r() * h;
    ctx.strokeStyle = r() > 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.05)";
    ctx.lineWidth = 0.8 + r() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.bezierCurveTo(x + w * 0.3, yy + (r() - 0.5) * 8, x + w * 0.65, yy + (r() - 0.5) * 8, x + w, yy + (r() - 0.5) * 6);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderPosterWall(input: PosterSceneInput): HTMLCanvasElement {
  const { canvas, ctx } = newScene();
  const room = ROOMS[input.seed % ROOMS.length];

  // the wall: lit from the left, slowly darker toward the right and the ceiling
  const wall = ctx.createLinearGradient(0, 0, GALLERY_W, GALLERY_H * 0.3);
  wall.addColorStop(0, mix(room.wall, "#ffffff", 0.35));
  wall.addColorStop(0.6, room.wall);
  wall.addColorStop(1, room.wallDeep);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);
  const top = ctx.createLinearGradient(0, 0, 0, 500);
  top.addColorStop(0, "rgba(40,30,20,0.16)");
  top.addColorStop(1, "rgba(40,30,20,0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, GALLERY_W, 500);
  grain(ctx, GALLERY_W, GALLERY_H, 0.05, input.seed + 3, 2);
  windowLight(ctx, [[760, 150], [1000, 70]], 0.16);

  // floor and skirting
  const floorY = 1600;
  const floor = ctx.createLinearGradient(0, floorY, 0, GALLERY_H);
  floor.addColorStop(0, mix(room.floor, "#000000", 0.14));
  floor.addColorStop(1, mix(room.floor, "#ffffff", 0.05));
  ctx.fillStyle = floor;
  ctx.fillRect(0, floorY, GALLERY_W, GALLERY_H - floorY);
  const rf = rng(input.seed + 9);
  for (let i = 0; i < 9; i++) {
    ctx.strokeStyle = "rgba(60,36,16,0.18)";
    ctx.lineWidth = 2;
    const x0 = (i / 8) * GALLERY_W;
    ctx.beginPath();
    ctx.moveTo(GALLERY_W / 2 + (x0 - GALLERY_W / 2) * 0.62, floorY);
    ctx.lineTo(GALLERY_W / 2 + (x0 - GALLERY_W / 2) * 1.5, GALLERY_H);
    ctx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.03 + rf() * 0.04})`;
    ctx.fillRect(rf() * GALLERY_W, floorY + rf() * 400, 40 + rf() * 120, 2);
  }
  ctx.fillStyle = "#f3f0ea";
  ctx.fillRect(0, floorY - 86, GALLERY_W, 86);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.fillRect(0, floorY - 86, GALLERY_W, 3);
  ctx.fillStyle = "rgba(0,0,0,0.1)";
  ctx.fillRect(0, floorY - 4, GALLERY_W, 4);
  const sbShade = ctx.createLinearGradient(0, floorY - 86, 0, floorY);
  sbShade.addColorStop(0, "rgba(0,0,0,0)");
  sbShade.addColorStop(1, "rgba(0,0,0,0.07)");
  ctx.fillStyle = sbShade;
  ctx.fillRect(0, floorY - 86, GALLERY_W, 86);

  // the sideboard
  const bx = 240, bw = 1120, slabY = 1196, slab = 38, bodyH = 268;
  const bodyY = slabY + slab;
  castShadow(ctx, (c, dx) => c.rect(bx + dx, bodyY, bw, bodyH + 100), { blur: 46, alpha: 0.26, dx: 36, dy: 0 });
  groundShadow(ctx, bx + bw / 2, floorY + 52, bw * 0.95, 0.38);
  // legs
  for (const lx of [bx + 54, bx + bw - 54]) {
    ctx.beginPath();
    ctx.moveTo(lx - 16, bodyY + bodyH);
    ctx.lineTo(lx + 16, bodyY + bodyH);
    ctx.lineTo(lx + 9, floorY + 52);
    ctx.lineTo(lx - 9, floorY + 52);
    ctx.closePath();
    ctx.fillStyle = room.woodDeep;
    ctx.fill();
  }
  woodPanel(ctx, bx, bodyY, bw, bodyH, room.wood, mix(room.wood, "#000000", 0.28), input.seed + 21);
  // doors, grooves and handles
  ctx.strokeStyle = "rgba(0,0,0,0.38)";
  ctx.lineWidth = 3;
  for (const x of [bx + 14, bx + bw / 2, bx + bw - 14]) {
    ctx.beginPath();
    ctx.moveTo(x, bodyY + 12);
    ctx.lineTo(x, bodyY + bodyH - 12);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.strokeRect(bx + 24, bodyY + 22, bw / 2 - 34, bodyH - 44);
  ctx.strokeRect(bx + bw / 2 + 12, bodyY + 22, bw / 2 - 34, bodyH - 44);
  for (const hx of [bx + bw / 2 - 52, bx + bw / 2 + 52]) {
    const hg = ctx.createLinearGradient(hx - 5, 0, hx + 5, 0);
    hg.addColorStop(0, "#f0d9a0");
    hg.addColorStop(1, "#8c6c2b");
    ctx.fillStyle = hg;
    ctx.fillRect(hx - 5, bodyY + bodyH / 2 - 36, 10, 72);
  }
  // top slab with its thin lit top face
  woodPanel(ctx, bx - 14, slabY, bw + 28, slab, mix(room.wood, "#ffffff", 0.12), room.wood, input.seed + 31);
  ctx.fillStyle = mix(room.wood, "#ffffff", 0.34);
  ctx.beginPath();
  ctx.moveTo(bx - 14, slabY);
  ctx.lineTo(bx + bw + 14, slabY);
  ctx.lineTo(bx + bw + 4, slabY - 14);
  ctx.lineTo(bx - 4, slabY - 14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(bx - 14, slabY + slab - 5, bw + 28, 5);

  // the frame
  const aspect = input.art.width / input.art.height;
  const fs = frameFit(aspect, 780, 960);
  const outer: Box = { x: GALLERY_W / 2 - fs.w / 2 + 20, y: Math.max(108, 620 - fs.h / 2), w: fs.w, h: fs.h };
  // the vase's stems stand in front of the wall, to the left of the frame
  castShadow(ctx, (c, dx) => c.rect(300 + dx, 560, 190, 640), { blur: 50, alpha: 0.1, dx: 70, dy: 14 });
  wallShadow(ctx, outer, 1);
  drawFramedPoster(ctx, input.art, outer, { color: input.frameColor, seed: input.seed });
  // right side thickness: a thin darker strip, as seen from a camera slightly to the left of the frame
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(outer.x + outer.w, outer.y + 6, 7, outer.h - 6);

  // props
  const surface = slabY - 14;
  driedStems(ctx, 364, surface - 232, 540, 150, 7, input.seed + 5, room.stems);
  vase(ctx, 364, surface, 250, 170, room.vase);
  const stackH = books(ctx, 960, surface, 270, room.books, input.seed + 8);
  pottedPlant(ctx, 1090, surface - stackH, 100, 76, 190, input.seed + 12, room.accent);
  mug(ctx, 560, surface, 78, 84, mix(room.accent, "#ffffff", 0.45));
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.restore();

  windowLight(ctx, [[300, 90]], 0.07, 0.28);
  vignette(ctx, 0.14);
  return canvas;
}

// --- 3. close-up of the print -----------------------------------------------------------------------------------------

type Corner = "tl" | "tr" | "bl" | "br";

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

// --- 4. a styled room -----------------------------------------------------------------------------------------------------

interface Mood {
  wall: string;
  wallDeep: string;
  shelf: string;
  glow: string;
  books: string[];
  mug: string;
  vase: string;
}

const MOODS: Mood[] = [
  { wall: "#31453d", wallDeep: "#1f2e28", shelf: "#c79a68", glow: "rgba(255,196,120,0.34)", books: ["#e6dccb", "#b4673f", "#223a4a"], mug: "#e8d8c2", vase: "#d9c7a6" },
  { wall: "#38424d", wallDeep: "#232b33", shelf: "#b98b5a", glow: "rgba(255,206,140,0.3)", books: ["#d8cbb2", "#7a8f6b", "#a85a46"], mug: "#f0e6d4", vase: "#c8a77f" },
  { wall: "#7d5a47", wallDeep: "#553a2c", shelf: "#d9b98c", glow: "rgba(255,214,150,0.34)", books: ["#2e3f4e", "#efe6d3", "#b46e4a"], mug: "#f3e8d6", vase: "#e3d3b1" },
];

export function renderPosterLifestyle(input: PosterSceneInput): HTMLCanvasElement {
  const { canvas, ctx } = newScene();
  const mood = MOODS[(input.seed >>> 3) % MOODS.length];
  const wall = ctx.createLinearGradient(0, 0, GALLERY_W, GALLERY_H);
  wall.addColorStop(0, mix(mood.wall, "#ffffff", 0.08));
  wall.addColorStop(1, mood.wallDeep);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);
  grain(ctx, GALLERY_W, GALLERY_H, 0.06, input.seed + 14, 2);

  // warm lamp glow from the upper right
  const glow = ctx.createRadialGradient(1380, 260, 20, 1380, 260, 1100);
  glow.addColorStop(0, mood.glow);
  glow.addColorStop(1, "rgba(255,190,110,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);

  const shelfTop = 1540;
  const shelfH = 46;
  const sx = 60, sw = GALLERY_W - 120;

  // the shelf comes first: everything stands on it
  castShadow(ctx, (c, dx) => c.rect(sx + dx, shelfTop, sw, shelfH + 14), { blur: 36, alpha: 0.4, dx: -26, dy: 30 });
  const top = ctx.createLinearGradient(0, shelfTop - 18, 0, shelfTop);
  top.addColorStop(0, mix(mood.shelf, "#ffffff", 0.35));
  top.addColorStop(1, mix(mood.shelf, "#ffffff", 0.1));
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(sx - 10, shelfTop);
  ctx.lineTo(sx + sw + 10, shelfTop);
  ctx.lineTo(sx + sw, shelfTop - 18);
  ctx.lineTo(sx, shelfTop - 18);
  ctx.closePath();
  ctx.fill();
  const front = ctx.createLinearGradient(sx, shelfTop, sx + sw, shelfTop);
  front.addColorStop(0, mood.shelf);
  front.addColorStop(1, mix(mood.shelf, "#000000", 0.3));
  ctx.fillStyle = front;
  ctx.fillRect(sx - 10, shelfTop, sw + 20, shelfH);
  const r = rng(input.seed + 40);
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx - 10, shelfTop, sw + 20, shelfH);
  ctx.clip();
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = r() > 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1 + r() * 1.5;
    const y = shelfTop + r() * shelfH;
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx + sw, y + (r() - 0.5) * 6);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(sx - 10, shelfTop + shelfH - 5, sw + 20, 5);
  // below the shelf the wall falls into shadow
  const low = ctx.createLinearGradient(0, shelfTop + shelfH, 0, GALLERY_H);
  low.addColorStop(0, "rgba(0,0,0,0.2)");
  low.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = low;
  ctx.fillRect(0, shelfTop + shelfH, GALLERY_W, GALLERY_H - shelfTop - shelfH);

  // the poster leans against the wall: it stands off the wall at the top, so its shadow is long and soft
  const lAspect = input.art.width / input.art.height;
  const lfs = frameFit(lAspect, 940, 1080);
  const outer: Box = { x: 890 - lfs.w / 2, y: shelfTop - 6 - lfs.h, w: lfs.w, h: lfs.h };
  castShadow(ctx, (c, dx) => c.rect(outer.x + dx, outer.y, outer.w, outer.h), { blur: 70, alpha: 0.4, dx: -30, dy: 26 });
  castShadow(ctx, (c, dx) => c.rect(outer.x + dx, outer.y, outer.w, outer.h), { blur: 14, alpha: 0.4, dx: -8, dy: 10 });
  drawFramedPoster(ctx, input.art, outer, { color: input.frameColor, seed: input.seed });
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(outer.x + 2, outer.y - 3, outer.w - 4, 3);

  // props in front of the frame's edges
  const surface = shelfTop - 4;
  pottedPlant(ctx, 250, surface, 130, 108, 230, input.seed + 7, "#d9cdb8");
  trailingPlant(ctx, 215, surface - 14, 300, 40, input.seed + 4);
  mug(ctx, 470, surface, 96, 104, mood.mug);
  const sb = books(ctx, 1300, surface, 210, mood.books, input.seed + 11);
  candle(ctx, 1405, surface - sb, 74, 70);
  driedStems(ctx, 1235, surface - 40, 380, 70, 3, input.seed + 15, mood.vase);
  vase(ctx, 1235, surface, 120, 84, mood.vase);

  vignette(ctx, 0.28);
  void hex;
  return canvas;
}
