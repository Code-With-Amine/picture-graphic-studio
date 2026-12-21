/**
 * Hand-drawn room props for the gallery scenes: a vase with dried stems, books, a potted plant, a candle, a mug,
 * a trailing plant. Flat shapes with gradients and highlights, lit from the top left, all deterministic.
 */
import { castShadow, hex, mix, rng, type Ctx } from "./kit";

/** A soft contact shadow on a surface just under an object. */
export function groundShadow(ctx: Ctx, cx: number, y: number, w: number, alpha = 0.3): void {
  ctx.save();
  ctx.translate(cx + w * 0.08, y);
  ctx.scale(1, 0.16);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.62);
  g.addColorStop(0, `rgba(25,16,8,${alpha})`);
  g.addColorStop(1, "rgba(25,16,8,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, w * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function lit(ctx: Ctx, x0: number, x1: number, light: string, mid: string, dark: string): CanvasGradient {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, light);
  g.addColorStop(0.35, mid);
  g.addColorStop(1, dark);
  return g;
}

/** A ceramic vase standing on `baseY`, centred on `cx`. */
export function vase(ctx: Ctx, cx: number, baseY: number, h: number, w: number, color: string): void {
  groundShadow(ctx, cx, baseY, w * 1.15, 0.34);
  const top = baseY - h;
  const neck = w * 0.17;
  const body = w / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - neck * 1.15, top);
  ctx.bezierCurveTo(cx - neck, top + h * 0.12, cx - body * 0.35, top + h * 0.2, cx - body, top + h * 0.56);
  ctx.bezierCurveTo(cx - body * 1.04, top + h * 0.84, cx - body * 0.62, baseY, cx - body * 0.4, baseY);
  ctx.lineTo(cx + body * 0.4, baseY);
  ctx.bezierCurveTo(cx + body * 0.62, baseY, cx + body * 1.04, top + h * 0.84, cx + body, top + h * 0.56);
  ctx.bezierCurveTo(cx + body * 0.35, top + h * 0.2, cx + neck, top + h * 0.12, cx + neck * 1.15, top);
  ctx.closePath();
  ctx.fillStyle = lit(ctx, cx - body, cx + body, mix(color, "#ffffff", 0.3), color, mix(color, "#000000", 0.38));
  ctx.fill();
  ctx.clip();
  // rim, a soft highlight stripe and the dark side
  ctx.fillStyle = "rgba(255,255,255,0.32)";
  ctx.beginPath();
  ctx.ellipse(cx - body * 0.46, top + h * 0.58, body * 0.09, h * 0.24, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(cx - body, baseY - h * 0.05, body * 2, h * 0.05);
  ctx.restore();
  // the opening
  ctx.fillStyle = mix(color, "#000000", 0.6);
  ctx.beginPath();
  ctx.ellipse(cx, top, neck * 1.15, neck * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Dried pampas-like stems leaning out of a vase. Feathery plumes are many fine translucent strokes. */
export function driedStems(ctx: Ctx, baseX: number, baseY: number, height: number, spread: number, count: number, seed: number, tone = "#d8c7a3"): void {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1) - 0.5;
    const lean = t * spread + (r() - 0.5) * spread * 0.25;
    const hh = height * (0.72 + r() * 0.28);
    const tipX = baseX + lean;
    const tipY = baseY - hh;
    const cx = baseX + lean * 0.25 + (r() - 0.5) * 18;
    const cy = baseY - hh * 0.55;
    ctx.save();
    ctx.strokeStyle = mix(tone, "#6f5a36", 0.45);
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(baseX + t * 14, baseY);
    ctx.quadraticCurveTo(cx, cy, tipX, tipY);
    ctx.stroke();
    // plume
    const plume = hh * 0.34;
    for (let k = 0; k < 70; k++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 0.9 + t * 0.3;
      const len = plume * (0.45 + r() * 0.55);
      const px = tipX + (r() - 0.5) * 10;
      const py = tipY + plume * 0.55 * (r() - 0.2);
      ctx.strokeStyle = hex(mix(tone, r() > 0.5 ? "#ffffff" : "#b29868", r() * 0.5), 0.18 + r() * 0.2);
      ctx.lineWidth = 1 + r() * 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + Math.cos(a) * len * 0.5 + (r() - 0.5) * 14, py + Math.sin(a) * len * 0.5, px + Math.cos(a) * len, py + Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** A stack of books lying flat; returns the height of the stack. */
export function books(ctx: Ctx, x: number, baseY: number, w: number, colors: string[], seed: number): number {
  const r = rng(seed);
  let y = baseY;
  groundShadow(ctx, x + w / 2, baseY, w * 1.05, 0.28);
  colors.forEach((c, i) => {
    const bw = w * (0.86 + r() * 0.14);
    const bh = 30 + r() * 16;
    const bx = x + (w - bw) / 2 + (r() - 0.5) * 22;
    y -= bh;
    const g = ctx.createLinearGradient(0, y, 0, y + bh);
    g.addColorStop(0, mix(c, "#ffffff", 0.14));
    g.addColorStop(1, mix(c, "#000000", 0.18));
    ctx.fillStyle = g;
    ctx.fillRect(bx, y, bw, bh);
    // the pages' edge on the right
    ctx.fillStyle = "#efe8d8";
    ctx.fillRect(bx + bw - bw * 0.07, y + bh * 0.14, bw * 0.07, bh * 0.72);
    ctx.fillStyle = "rgba(120,100,70,0.35)";
    for (let k = 1; k < 4; k++) ctx.fillRect(bx + bw - bw * 0.07, y + bh * (0.14 + 0.72 * (k / 4)), bw * 0.07, 1);
    // spine highlight and a thin title band
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(bx, y, bw, 2);
    ctx.fillStyle = hex(mix(c, "#ffffff", 0.55), 0.55);
    ctx.fillRect(bx + bw * 0.12, y + bh * 0.4, bw * 0.28, 2.5);
    void i;
  });
  return baseY - y;
}

/** A terracotta pot with a leafy plant. */
export function pottedPlant(ctx: Ctx, cx: number, baseY: number, potW: number, potH: number, leafH: number, seed: number, potColor = "#b86f4e"): void {
  const r = rng(seed);
  groundShadow(ctx, cx, baseY, potW * 1.3, 0.3);
  // leaves behind the rim
  const leaf = (x: number, y: number, len: number, wid: number, rot: number, color: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const g = ctx.createLinearGradient(-wid, 0, wid, 0);
    g.addColorStop(0, mix(color, "#ffffff", 0.18));
    g.addColorStop(1, mix(color, "#000000", 0.28));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-wid, -len * 0.25, -wid * 0.9, -len * 0.8, 0, -len);
    ctx.bezierCurveTo(wid * 0.9, -len * 0.8, wid, -len * 0.25, 0, 0);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(0, -len * 0.9);
    ctx.stroke();
    ctx.restore();
  };
  const greens = ["#4d7a55", "#5f8f63", "#3f6a4a", "#74a070", "#35603f"];
  const rimY = baseY - potH;
  for (let i = 0; i < 17; i++) {
    const a = (r() - 0.5) * 2.5;
    const len = leafH * (0.45 + r() * 0.55);
    leaf(cx + (r() - 0.5) * potW * 0.5, rimY + 6, len, len * (0.2 + r() * 0.08), a, greens[i % greens.length]);
  }
  // the pot
  ctx.beginPath();
  ctx.moveTo(cx - potW / 2, rimY);
  ctx.lineTo(cx + potW / 2, rimY);
  ctx.lineTo(cx + potW * 0.38, baseY);
  ctx.lineTo(cx - potW * 0.38, baseY);
  ctx.closePath();
  ctx.fillStyle = lit(ctx, cx - potW / 2, cx + potW / 2, mix(potColor, "#ffffff", 0.25), potColor, mix(potColor, "#000000", 0.35));
  ctx.fill();
  ctx.fillStyle = lit(ctx, cx - potW * 0.54, cx + potW * 0.54, mix(potColor, "#ffffff", 0.3), mix(potColor, "#ffffff", 0.05), mix(potColor, "#000000", 0.3));
  ctx.fillRect(cx - potW * 0.54, rimY - potH * 0.16, potW * 1.08, potH * 0.2);
}

/** A trailing plant: a stem that hangs down from a pot, with leaves along it. */
export function trailingPlant(ctx: Ctx, fromX: number, fromY: number, drop: number, sway: number, seed: number): void {
  const r = rng(seed);
  const greens = ["#4d7a55", "#5f8f63", "#3f6a4a", "#74a070"];
  for (let s = 0; s < 4; s++) {
    const len = drop * (0.55 + r() * 0.45);
    const sx = fromX + (r() - 0.5) * 70;
    const swayX = sway * (0.6 + r() * 0.8) * (s % 2 ? 1 : -1);
    const pt = (t: number) => ({
      x: sx + swayX * Math.sin(t * 2.6) * 0.5 + (t * t) * swayX * 0.3,
      y: fromY + t * len,
    });
    ctx.save();
    ctx.strokeStyle = "#4b6b45";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 30; i++) {
      const p = pt(i / 30);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
    const n = Math.round(len / 38);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const p = pt(t);
      const side = i % 2 ? 1 : -1;
      const size = 26 + r() * 14 - t * 6;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(side * (0.9 + r() * 0.5));
      const color = greens[(i + s) % greens.length];
      const g = ctx.createLinearGradient(-size, 0, size, 0);
      g.addColorStop(0, mix(color, "#ffffff", 0.2));
      g.addColorStop(1, mix(color, "#000000", 0.25));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(size * 0.9, -size * 0.2, size * 0.95, size * 0.95, 0, size * 1.25);
      ctx.bezierCurveTo(-size * 0.95, size * 0.95, -size * 0.9, -size * 0.2, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** A pillar candle in a small glass or ceramic holder, with a glowing flame. */
export function candle(ctx: Ctx, cx: number, baseY: number, h: number, w: number, holder = "#e8dfcf"): void {
  groundShadow(ctx, cx, baseY, w * 1.5, 0.3);
  const g = lit(ctx, cx - w / 2, cx + w / 2, mix(holder, "#ffffff", 0.4), holder, mix(holder, "#000000", 0.25));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, baseY - h, w, h, [w * 0.12, w * 0.12, w * 0.2, w * 0.2]);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(cx - 1.2, baseY - h - 12, 2.4, 12);
  const glow = ctx.createRadialGradient(cx, baseY - h - 22, 2, cx, baseY - h - 22, 70);
  glow.addColorStop(0, "rgba(255,214,140,0.65)");
  glow.addColorStop(1, "rgba(255,214,140,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, baseY - h - 22, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffe7a8";
  ctx.beginPath();
  ctx.ellipse(cx, baseY - h - 22, 4.2, 11, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** A ceramic mug seen from the side, with a handle on the right. */
export function mug(ctx: Ctx, cx: number, baseY: number, w: number, h: number, color: string): void {
  groundShadow(ctx, cx, baseY, w * 1.3, 0.3);
  ctx.strokeStyle = mix(color, "#000000", 0.18);
  ctx.lineWidth = w * 0.11;
  ctx.beginPath();
  ctx.arc(cx + w * 0.5, baseY - h * 0.52, h * 0.24, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.fillStyle = lit(ctx, cx - w / 2, cx + w / 2, mix(color, "#ffffff", 0.3), color, mix(color, "#000000", 0.3));
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, baseY - h, w, h, [w * 0.05, w * 0.05, w * 0.16, w * 0.16]);
  ctx.fill();
  ctx.fillStyle = mix(color, "#000000", 0.55);
  ctx.beginPath();
  ctx.ellipse(cx, baseY - h, w / 2, w * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Soft cast shadow of a prop onto the wall behind it (light from the upper left, so it falls right and down). */
export function wallCast(ctx: Ctx, trace: (c: Ctx, dx: number) => void, blur: number, alpha: number): void {
  castShadow(ctx, trace, { blur, alpha, dx: 38, dy: 20 });
}
