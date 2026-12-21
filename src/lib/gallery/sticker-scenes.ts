/**
 * The sticker pictures. The hero is drawn here: the die-cut sticker (artwork, white border and the edge of the
 * cut, exactly as it will be printed) lying on a clean surface with a soft shadow and a faint vinyl sheen. The
 * laptop, phone and notebook pictures reuse the 3D mockup scenes of the print studio.
 */
import { context, grain, makeCanvas, type Ctx } from "./kit";
import { GALLERY_H, GALLERY_W } from "./poster-scenes";

export interface StickerSceneInput {
  /** The finished sticker: artwork + border, transparent outside the cut path. See stickerDecal(). */
  sticker: HTMLCanvasElement;
  seed: number;
}

/**
 * Presentation only, and only on the mockup: the print file has no shadow or sheen. The shadow follows the real
 * cut path because it is cast from the sticker's own alpha.
 */
export function renderStickerHero(input: StickerSceneInput): HTMLCanvasElement {
  const canvas = makeCanvas(GALLERY_W, GALLERY_H);
  const ctx: Ctx = context(canvas);
  const bg = ctx.createRadialGradient(GALLERY_W * 0.42, GALLERY_H * 0.34, 60, GALLERY_W / 2, GALLERY_H / 2, GALLERY_H * 0.82);
  bg.addColorStop(0, "#f7f5f1");
  bg.addColorStop(0.65, "#e9e6e0");
  bg.addColorStop(1, "#d5d1c9");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);
  grain(ctx, GALLERY_W, GALLERY_H, 0.05, input.seed, 2);

  // the sticker, fitted without ever being cropped or distorted, turned a few degrees like a hand-placed one
  const s = input.sticker;
  const maxW = GALLERY_W * 0.74;
  const maxH = GALLERY_H * 0.62;
  const k = Math.min(maxW / s.width, maxH / s.height);
  const w = s.width * k;
  const h = s.height * k;
  const angle = (-4 * Math.PI) / 180;

  // the sticker and its vinyl sheen go on a layer of their own, so the shadows can be cast from its real outline
  const layer = makeCanvas(GALLERY_W, GALLERY_H);
  const lc = context(layer);
  lc.translate(GALLERY_W / 2, GALLERY_H / 2 - 20);
  lc.rotate(angle);
  lc.drawImage(s, -w / 2, -h / 2, w, h);
  // faint diagonal highlight, kept inside the sticker by painting it only where the sticker already is
  lc.globalCompositeOperation = "source-atop";
  const g = lc.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, "rgba(255,255,255,0.20)");
  g.addColorStop(0.35, "rgba(255,255,255,0)");
  g.addColorStop(0.55, "rgba(255,255,255,0.10)");
  g.addColorStop(0.7, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(0,0,0,0.05)");
  lc.fillStyle = g;
  lc.fillRect(-w, -h, 2 * w, 2 * h);

  // soft ground shadow, then the tight edge shadow that shows the thickness of the vinyl
  for (const [blur, alpha, dx, dy] of [[w * 0.05, 0.3, w * 0.012, w * 0.03], [w * 0.008, 0.38, w * 0.003, w * 0.006]] as const) {
    ctx.save();
    ctx.shadowColor = `rgba(40,30,20,${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 20000 + dx;
    ctx.shadowOffsetY = dy;
    ctx.drawImage(layer, -20000, 0);
    ctx.restore();
  }
  ctx.drawImage(layer, 0, 0);

  const vg = ctx.createRadialGradient(GALLERY_W / 2, GALLERY_H * 0.46, GALLERY_H * 0.35, GALLERY_W / 2, GALLERY_H * 0.46, GALLERY_H * 0.82);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(20,14,8,0.12)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, GALLERY_W, GALLERY_H);
  return canvas;
}
