/**
 * Does this picture REALLY have transparency? A PNG with an alpha channel can be fully opaque, and
 * a JPEG can sit inside a file named ".png". So the answer comes from the pixels: how much is
 * see-through, whether the see-through part is the background around the subject (a cut-out) or
 * just a few holes or a soft shadow, and where the subject is.
 */
import type { Raster } from "./types";

export type AlphaVerdict = "cutout" | "opaque" | "ambiguous" | "empty";

export interface AlphaAnalysis {
  width: number;
  height: number;
  /** Pixels that are practically invisible (alpha < 16). */
  transparentFraction: number;
  /** Pixels in between (16–239): soft edges, shadows, glass. */
  semiFraction: number;
  /** Transparent pixels connected to the picture's border: the "outside" of a cut-out. */
  outsideFraction: number;
  /** Share of the 1 px frame around the picture that is transparent. */
  borderTransparentFraction: number;
  /** Pixels that count as artwork (alpha ≥ threshold). */
  subjectFraction: number;
  subjectBox: { x: number; y: number; w: number; h: number } | null;
  /** The artwork reaches the picture's edge on this side: the outline there would be clipped. */
  touches: { left: boolean; top: boolean; right: boolean; bottom: boolean };
  /** A band of semi-transparent pixels wider than a soft edge: probably a baked-in drop shadow. */
  shadowSuspected: boolean;
  verdict: AlphaVerdict;
  reasons: string[];
}

export function analyzeAlpha(img: Raster, subjectThreshold = 96): AlphaAnalysis {
  const { width: w, height: h, data } = img;
  const n = w * h;
  let transparent = 0;
  let semi = 0;
  let subject = 0;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a < 16) transparent++;
      else if (a < 240) semi++;
      if (a >= subjectThreshold) {
        subject++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // transparent pixels connected to the border
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  let outside = 0;
  const push = (i: number) => {
    if (!seen[i] && data[i * 4 + 3] < 16) {
      seen[i] = 1;
      stack[sp++] = i;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  let borderTransparent = 0;
  let borderCount = 0;
  for (let x = 0; x < w; x++) {
    borderCount += h > 1 ? 2 : 1;
    if (data[x * 4 + 3] < 16) borderTransparent++;
    if (h > 1 && data[((h - 1) * w + x) * 4 + 3] < 16) borderTransparent++;
  }
  for (let y = 1; y < h - 1; y++) {
    borderCount += w > 1 ? 2 : 1;
    if (data[y * w * 4 + 3] < 16) borderTransparent++;
    if (w > 1 && data[(y * w + w - 1) * 4 + 3] < 16) borderTransparent++;
  }
  while (sp > 0) {
    const i = stack[--sp];
    outside++;
    const x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < n - w) push(i + w);
  }

  const touches = { left: false, top: false, right: false, bottom: false };
  for (let y = 0; y < h; y++) {
    if (data[(y * w) * 4 + 3] >= subjectThreshold) touches.left = true;
    if (data[(y * w + w - 1) * 4 + 3] >= subjectThreshold) touches.right = true;
  }
  for (let x = 0; x < w; x++) {
    if (data[x * 4 + 3] >= subjectThreshold) touches.top = true;
    if (data[((h - 1) * w + x) * 4 + 3] >= subjectThreshold) touches.bottom = true;
  }

  // A soft edge is a pixel or two wide. Many semi-transparent pixels sitting well away from any opaque
  // pixel make a "halo": a baked-in shadow or glow. Count semi pixels that have a semi neighbour on
  // all four sides.
  let softInterior = 0;
  if (semi > 0) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const a = data[i * 4 + 3];
        if (a < 16 || a >= 240) continue;
        const s = (j: number) => data[j * 4 + 3] >= 16 && data[j * 4 + 3] < 240;
        if (s(i - 1) && s(i + 1) && s(i - w) && s(i + w)) softInterior++;
      }
    }
  }

  const transparentFraction = transparent / n;
  const semiFraction = semi / n;
  const outsideFraction = outside / n;
  const subjectFraction = subject / n;
  const reasons: string[] = [];
  let verdict: AlphaVerdict;
  if (subject === 0) {
    verdict = "empty";
    reasons.push("Every pixel is transparent or nearly so: there is no artwork.");
  } else if (transparentFraction < 0.002 && semiFraction < 0.01) {
    verdict = "opaque";
    reasons.push(transparentFraction === 0 && semiFraction === 0 ? "No pixel is transparent." : "Almost no pixel is transparent — nothing the cutter could follow.");
  } else if (outsideFraction >= 0.02) {
    verdict = "cutout";
    reasons.push(`${(outsideFraction * 100).toFixed(0)}% of the picture is transparent background around the artwork.`);
  } else {
    verdict = "ambiguous";
    if (transparentFraction >= 0.002) reasons.push(`Only ${(transparentFraction * 100).toFixed(1)}% of the picture is transparent${outsideFraction < transparentFraction * 0.5 ? " and most of it is enclosed inside the artwork rather than around it" : ""}.`);
    if (semiFraction >= 0.01) reasons.push(`${(semiFraction * 100).toFixed(1)}% of the pixels are semi-transparent (a soft shadow, glow or watermark?).`);
  }
  const shadowSuspected = softInterior / Math.max(1, subject) > 0.03;
  if (shadowSuspected && verdict !== "empty") reasons.push("A wide band of semi-transparent pixels surrounds the artwork — it looks like a baked-in drop shadow, which would print as a grey haze.");
  const subjectBox = maxX >= 0 ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null;
  if (verdict === "cutout" && (touches.left || touches.top || touches.right || touches.bottom)) {
    const sides = (Object.keys(touches) as Array<keyof typeof touches>).filter((k) => touches[k]);
    reasons.push(`The artwork touches the ${sides.join(", ")} edge of the picture; the outline there follows the picture's edge.`);
  }
  if (verdict === "cutout" && subjectFraction < 0.03) reasons.push("The artwork covers only a small part of the picture: crop away the empty canvas for a sharper result.");
  return {
    width: w,
    height: h,
    transparentFraction,
    semiFraction,
    outsideFraction,
    borderTransparentFraction: borderCount ? borderTransparent / borderCount : 0,
    subjectFraction,
    subjectBox,
    touches,
    shadowSuspected,
    verdict,
    reasons,
  };
}

/** Crops a picture to a box (used to trim empty canvas around a cut-out). */
export function cropRaster(img: Raster, box: { x: number; y: number; w: number; h: number }): Raster {
  const out = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) {
    const src = ((box.y + y) * img.width + box.x) * 4;
    out.set(img.data.subarray(src, src + box.w * 4), y * box.w * 4);
  }
  return { width: box.w, height: box.h, data: out };
}
