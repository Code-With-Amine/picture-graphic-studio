/**
 * Reading the room's light from the customer's photo, so the artwork can be made
 * to look like it really hangs there instead of being pasted on top.
 *
 * Everything works on a tiny grid (≈96 px wide) averaged down from the photo, which
 * is plenty for low-frequency lighting (gradients, a window's glow, a dim corner) and
 * keeps the per-frame work negligible. All functions are pure, so they are unit tested.
 */

import { boxBlur } from "./freespace";
import { clamp, lerp, pointInQuad, quadCentroid, scaleQuad, type Point, type Quad } from "./geometry";

export interface LightGrid {
  width: number;
  height: number;
  /** Channels in 0–1 (still gamma encoded: close to what the eye compares). */
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  luma: Float32Array;
}

export const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export function gridFromRGBA(rgba: ArrayLike<number>, width: number, height: number): LightGrid {
  const n = width * height;
  const r = new Float32Array(n);
  const g = new Float32Array(n);
  const b = new Float32Array(n);
  const luma = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    r[i] = rgba[i * 4] / 255;
    g[i] = rgba[i * 4 + 1] / 255;
    b[i] = rgba[i * 4 + 2] / 255;
    luma[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
  }
  return { width, height, r, g, b, luma };
}

/** Blurs every channel; `radius` is in grid cells. */
export function blurGrid(grid: LightGrid, radius: number, passes = 2): LightGrid {
  const blur = (c: Float32Array) => {
    let out = c;
    for (let i = 0; i < passes; i++) out = boxBlur(out, grid.width, grid.height, radius);
    return out;
  };
  return { width: grid.width, height: grid.height, r: blur(grid.r), g: blur(grid.g), b: blur(grid.b), luma: blur(grid.luma) };
}

/**
 * Which way the room's light comes from, as the angle (degrees, screen space, 0 = right,
 * 90 = down) pointing TOWARD the light, plus how lopsided the lighting is (0–1).
 */
export function estimateLightDirection(grid: LightGrid): { angleDeg: number; strength: number } {
  const { width: w, height: h, luma } = blurGrid(grid, Math.max(1, Math.round(grid.width / 12)));
  let mean = 0;
  for (let i = 0; i < luma.length; i++) mean += luma[i];
  mean /= luma.length;

  let vx = 0;
  let vy = 0;
  let total = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = luma[y * w + x] - mean;
      vx += ((x + 0.5) / w - 0.5) * d;
      vy += ((y + 0.5) / h - 0.5) * d;
      total += Math.abs(d);
    }
  }
  const strength = total === 0 ? 0 : clamp(Math.hypot(vx, vy) / (total * 0.5), 0, 1);
  // Not enough contrast to say: assume the classic "window up on the left".
  if (strength < 0.04) return { angleDeg: -135, strength };
  return { angleDeg: (Math.atan2(vy, vx) * 180) / Math.PI, strength };
}

/** Grid cells whose centre lies inside `quad` (the quad is given in photo pixels). */
function cellsInside(grid: LightGrid, quad: Quad, photo: { width: number; height: number }): number[] {
  const sx = photo.width / grid.width;
  const sy = photo.height / grid.height;
  const cells: number[] = [];
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (pointInQuad({ x: (x + 0.5) * sx, y: (y + 0.5) * sy }, quad)) cells.push(y * grid.width + x);
    }
  }
  return cells;
}

function nearestCell(grid: LightGrid, p: Point, photo: { width: number; height: number }): number {
  const x = clamp(Math.floor((p.x / photo.width) * grid.width), 0, grid.width - 1);
  const y = clamp(Math.floor((p.y / photo.height) * grid.height), 0, grid.height - 1);
  return y * grid.width + x;
}

export interface Lightmap {
  width: number;
  height: number;
  /** RGBA, ready for ImageData. The artwork is MULTIPLIED by this. */
  rgba: Uint8ClampedArray<ArrayBuffer>;
  /** The surface's overall brightness (0–1) – handy for shadow strength. */
  brightness: number;
}

const roomCache = new WeakMap<LightGrid, number>();

/**
 * How brightly the whole room is lit: the 95th percentile of the photo's brightness.
 * A dark wall in a sunny room is just dark paint (the ceiling, a window or a lamp still
 * read bright); a dim room has nothing bright anywhere. Cached per grid.
 */
export function roomBrightness(grid: LightGrid): number {
  let v = roomCache.get(grid);
  if (v === undefined) {
    const sorted = Float32Array.from(grid.luma).sort();
    v = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
    roomCache.set(grid, v);
  }
  return v;
}

/**
 * Builds the multiply-map for one item: how bright and how warm/cool the light is at
 * every point across it, relative to the brightest lit part of the surrounding wall.
 *
 * Multiplying can only darken, which is physically right — printed paper can never
 * be brighter than the paper itself — so the best-lit area keeps the artwork's own
 * colours and everything else follows the room's shading.
 *
 * @param blurred a grid already passed through `blurGrid` (computed once per photo)
 * @param strength 0 = no adaptation (map is all white), 1 = full
 */
export function buildLightmap(blurred: LightGrid, quad: Quad, photo: { width: number; height: number }, strength: number): Lightmap {
  const s = clamp(strength, 0, 1);
  const { width, height } = blurred;
  const rgba = new Uint8ClampedArray(width * height * 4);

  // The item plus a generous ring of wall around it.
  const region = cellsInside(blurred, scaleQuad(quad, 1.6, quadCentroid(quad)), photo);
  if (region.length === 0) region.push(nearestCell(blurred, quadCentroid(quad), photo));

  const lumas = region.map((i) => blurred.luma[i]).sort((a, b) => a - b);
  const p90 = Math.max(0.02, lumas[Math.min(lumas.length - 1, Math.floor(lumas.length * 0.9))]);

  let mr = 0;
  let mg = 0;
  let mb = 0;
  for (const i of region) {
    mr += blurred.r[i];
    mg += blurred.g[i];
    mb += blurred.b[i];
  }
  mr /= region.length;
  mg /= region.length;
  mb /= region.length;
  const ml = Math.max(0.02, 0.299 * mr + 0.587 * mg + 0.114 * mb);

  // Colour of the light: only partly follow the surface, whose own colour isn't the light's.
  const tintAmount = 0.45 * s;
  let tr = lerp(1, mr / ml, tintAmount);
  let tg = lerp(1, mg / ml, tintAmount);
  let tb = lerp(1, mb / ml, tintAmount);
  const tmax = Math.max(tr, tg, tb);
  tr /= tmax;
  tg /= tmax;
  tb /= tmax;

  // A dim room dims the print; a bright one leaves it alone. Judged by the whole photo, so a
  // dark-painted wall (or a dark laptop lid) in a well-lit room does not darken the artwork.
  const lit = Math.max(p90, roomBrightness(blurred));
  const exposure = lerp(1, lerp(0.6, 1, smoothstep(0.18, 0.62, lit)), s);

  for (let i = 0; i < width * height; i++) {
    // Real light falls off gently; anything darker than ~half is an object behind the print, not shade.
    const relative = clamp(blurred.luma[i] / p90, 0.5, 1);
    const gain = lerp(1, relative, s) * exposure;
    rgba[i * 4] = clamp(gain * tr, 0, 1) * 255;
    rgba[i * 4 + 1] = clamp(gain * tg, 0, 1) * 255;
    rgba[i * 4 + 2] = clamp(gain * tb, 0, 1) * 255;
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba, brightness: p90 };
}

/** Shadow offset direction (unit vector): opposite to where the light comes from. */
export function shadowDirection(lightAngleDeg: number): Point {
  const a = (lightAngleDeg * Math.PI) / 180;
  return { x: -Math.cos(a), y: -Math.sin(a) };
}
