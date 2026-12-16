/**
 * Surfaces the studio can put artwork on, and how an item is fitted onto one.
 *
 * A surface is either FREE space (smooth wall the customer can hang things on) or an
 * OBJECT (a rectangle-like thing found in the photo: a screen, a laptop lid, a phone,
 * a picture frame). Both end up as a quad in photo pixels.
 */

import {
  dist,
  pt,
  quadArea,
  quadBounds,
  quadFromRect,
  quadHeight,
  quadWidth,
  unitToQuad,
  type Point,
  type Quad,
  type Rect,
} from "./geometry";
import { largestFreeRect, occupy, preferredCentre, type Mask } from "./freespace";

export interface Surface {
  id: string;
  kind: "free" | "object";
  label: string;
  quad: Quad;
  /** Higher is better; used to sort suggestions. */
  score: number;
}

/** Orders four unordered corner points as top-left, top-right, bottom-right, bottom-left. */
export function orderQuadPoints(points: readonly Point[]): Quad {
  if (points.length !== 4) throw new Error("A quad needs exactly four points");
  const bySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y));
  const byDiff = [...points].sort((a, b) => a.x - a.y - (b.x - b.y));
  const tl = bySum[0];
  const br = bySum[3];
  const bl = byDiff[0];
  const tr = byDiff[3];
  return [tl, tr, br, bl];
}

/** Interior angle at `b` in degrees. */
function angleAt(a: Point, b: Point, c: Point): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Is this quad a believable flat rectangle seen from some angle (not a sliver or a wild shape)? */
export function isPlausibleSurface(q: Quad, photo: { width: number; height: number }): boolean {
  const fraction = quadArea(q) / (photo.width * photo.height);
  if (fraction < 0.012 || fraction > 0.92) return false;
  const w = quadWidth(q);
  const h = quadHeight(q);
  if (h < 1 || w / h > 6 || h / w > 6) return false;
  for (let i = 0; i < 4; i++) {
    const angle = angleAt(q[(i + 3) % 4], q[i], q[(i + 1) % 4]);
    if (angle < 40 || angle > 140) return false;
  }
  // Opposite sides should be comparable in length (strong perspective is fine, wild shapes are not).
  const top = dist(q[0], q[1]);
  const bottom = dist(q[3], q[2]);
  const left = dist(q[0], q[3]);
  const right = dist(q[1], q[2]);
  return Math.max(top, bottom) / Math.max(1, Math.min(top, bottom)) < 3 && Math.max(left, right) / Math.max(1, Math.min(left, right)) < 3;
}

function intersectionOverUnion(a: Rect, b: Rect): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const union = a.width * a.height + b.width * b.height - inter;
  return union <= 0 ? 0 : inter / union;
}

/** Keeps the best surface among near-duplicates (greedy non-maximum suppression). */
export function suppressOverlaps(surfaces: Surface[], maxIou = 0.55): Surface[] {
  const sorted = [...surfaces].sort((a, b) => b.score - a.score);
  const kept: Surface[] = [];
  for (const s of sorted) {
    const box = quadBounds(s.quad);
    if (kept.every((k) => intersectionOverUnion(box, quadBounds(k.quad)) < maxIou)) kept.push(s);
  }
  return kept;
}

/**
 * Fits an artwork of the given proportions inside a surface quad, centred, filling
 * `fill` of the surface along its tighter side. Because it works in the surface's
 * own coordinates, the placed item inherits the surface's perspective.
 */
export function placeInQuad(surface: Quad, aspect: number, fill = 0.72): Quad {
  const map = unitToQuad(surface);
  if (!map) return surface;
  const surfaceAspect = quadWidth(surface) / Math.max(1e-6, quadHeight(surface));
  const fw = Math.min(fill, (fill * aspect) / surfaceAspect);
  const fh = (fw * surfaceAspect) / aspect;
  const half = (v: number) => v / 2;
  return [
    map(pt(0.5 - half(fw), 0.5 - half(fh))),
    map(pt(0.5 + half(fw), 0.5 - half(fh))),
    map(pt(0.5 + half(fw), 0.5 + half(fh))),
    map(pt(0.5 - half(fw), 0.5 + half(fh))),
  ];
}

export interface Detection {
  /** Smooth, empty wall space on the analysis grid. */
  mask: Mask;
  /** Photo pixels per mask pixel. */
  scale: number;
  objects: Surface[];
}

const rectToQuad = (r: Rect, scale: number): Quad => quadFromRect(r.x * scale, r.y * scale, r.width * scale, r.height * scale);

/** Suggested wall spots for the surfaces list (several non-overlapping 4:5 areas). */
export function suggestFreeSpots(detection: Detection, count = 3): Surface[] {
  const spots: Surface[] = [];
  let mask = detection.mask;
  for (let i = 0; i < count; i++) {
    const rect = largestFreeRect(mask, 0.8, { fraction: 0.8 });
    if (!rect || rect.width < mask.width * 0.08) break;
    spots.push({
      id: `free-${i}`,
      kind: "free",
      label: i === 0 ? "Best wall space" : `Wall space ${i + 1}`,
      quad: rectToQuad(rect, detection.scale),
      score: rect.width * rect.height,
    });
    mask = occupy(mask, rect, Math.max(2, mask.width * 0.02));
  }
  return spots;
}

export interface PlaceOptions {
  type: "poster" | "sticker";
  aspect: number;
  /** Quads already on the photo (photo px), so a new item avoids them. */
  taken: Quad[];
  photo: { width: number; height: number };
}

/** Chooses where a newly added item should land, in photo pixels. Always returns a usable quad. */
export function autoPlace(detection: Detection | null, { type, aspect, taken, photo }: PlaceOptions): Quad {
  const fallbackWidth = photo.width * (type === "sticker" ? 0.16 : 0.3);
  const fallbackHeight = fallbackWidth / aspect;
  const offset = taken.length * photo.width * 0.03;
  const fallback = quadFromRect(
    Math.min(photo.width - fallbackWidth, photo.width / 2 - fallbackWidth / 2 + offset),
    Math.min(photo.height - fallbackHeight, photo.height * 0.3 + offset),
    fallbackWidth,
    fallbackHeight,
  );
  if (!detection) return fallback;

  // Stickers belong on objects (a laptop lid, a phone): take the biggest one that is still free.
  if (type === "sticker") {
    const free = detection.objects
      .filter((o) => !taken.some((t) => boundsOverlap(quadBounds(t), quadBounds(o.quad), 0.5)))
      .sort((a, b) => b.score - a.score)[0];
    if (free) return placeInQuad(free.quad, aspect, 0.5);
  }

  let mask = detection.mask;
  for (const t of taken) {
    const b = quadBounds(t);
    mask = occupy(
      mask,
      { x: b.x / detection.scale, y: b.y / detection.scale, width: b.width / detection.scale, height: b.height / detection.scale },
      Math.max(2, mask.width * 0.015),
    );
  }
  const rect = largestFreeRect(mask, aspect, { fraction: type === "sticker" ? 0.3 : 0.55, prefer: preferredCentre(mask) ?? undefined });
  return rect ? rectToQuad(rect, detection.scale) : fallback;
}

function boundsOverlap(a: Rect, b: Rect, minFractionOfSmaller: number): boolean {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return inter / Math.max(1, Math.min(a.width * a.height, b.width * b.height)) > minFractionOfSmaller;
}
