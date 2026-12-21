/**
 * Finds the artwork size that makes the FINISHED sticker (the cut path's box, border included) the size that was
 * asked for. For most pictures the finished size is the artwork size plus a fixed border, so one correction is
 * enough; a picture with stray fragments is not linear (the speck filter works in mm², so a smaller sticker drops
 * more of them), so the search repeats a few times and keeps the closest result instead of trusting one guess.
 */
import type { StickerOutlines } from "./sticker";

export interface SizingResult {
  widthMm: number;
  heightMm: number;
  outlines: StickerOutlines;
  /** The finished size on the driving axis, mm. */
  finishedMm: number;
  /** finishedMm − target, mm. */
  errorMm: number;
  passes: number;
}

export const boxOf = (o: Pick<StickerOutlines, "bounds">) => ({ w: o.bounds.maxX - o.bounds.minX, h: o.bounds.maxY - o.bounds.minY });

export async function solveFinishedSize(o: {
  /** The finished size to reach on the driving axis, mm. */
  targetMm: number;
  axis: "w" | "h";
  /** The artwork width to try first. */
  startWidthMm: number;
  /** Artwork height ÷ width. */
  aspect: number;
  build: (widthMm: number, heightMm: number) => Promise<StickerOutlines>;
  toleranceMm?: number;
  maxPasses?: number;
  /** An already built result for `startWidthMm`, to save one pass. */
  first?: StickerOutlines;
}): Promise<SizingResult> {
  const tol = o.toleranceMm ?? 0.25;
  const maxPasses = o.maxPasses ?? 5;
  const measure = (out: StickerOutlines) => (o.axis === "w" ? boxOf(out).w : boxOf(out).h);
  let widthMm = Math.max(2, o.startWidthMm);
  let best: SizingResult | null = null;
  let prev: { w: number; got: number } | null = null;
  for (let pass = 1; pass <= maxPasses; pass++) {
    const heightMm = widthMm * o.aspect;
    const outlines = pass === 1 && o.first ? o.first : await o.build(widthMm, heightMm);
    const got = measure(outlines);
    const result: SizingResult = { widthMm, heightMm, outlines, finishedMm: got, errorMm: got - o.targetMm, passes: pass };
    if (!best || Math.abs(result.errorMm) < Math.abs(best.errorMm)) best = result;
    if (Math.abs(result.errorMm) <= tol) return result;
    // secant step when two points are known and the slope is sane, otherwise add the difference
    let next = widthMm + (o.targetMm - got) * (o.axis === "w" ? 1 : 1 / o.aspect);
    if (prev && Math.abs(widthMm - prev.w) > 1e-6) {
      const slope = (got - prev.got) / (widthMm - prev.w);
      if (slope > 0.05 && slope < 20) next = widthMm + (o.targetMm - got) / slope;
    }
    prev = { w: widthMm, got };
    widthMm = Math.max(2, Math.min(next, o.startWidthMm * 6));
  }
  return { ...best!, passes: maxPasses };
}
