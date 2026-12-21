/**
 * Sticker outlines. From the artwork's alpha channel and a physical size this produces, in
 * millimetres:
 *
 *   artwork  — the silhouette of the printed design
 *   border   — the printed border band's outer edge
 *   cutline  — the path the cutter follows (smooth, rounded, one loop per separate piece)
 *   bleed    — where the printed border colour stops beyond the cut path
 *   keepout  — the zone no other sticker may enter (nesting)
 *
 * The border is decoration; only the cutline is a cut path.
 */
import { buildRegionField, buildSubjectField, alphaPlane } from "./field";
import { fitOutline, polyBounds, polysBounds, signedArea, simplifyClosed, type BezierLoop, type Box, type Poly } from "./polygon";
import type { Raster, StickerConfig } from "./types";

export interface StickerOutlines {
  widthMm: number;
  heightMm: number;
  /** How far beyond the cut path `keepout` reaches (the nesting spacing it was built for). */
  keepoutMm: number;
  artwork: Poly[];
  border: Poly[];
  /** Smooth cut path: Bézier loops (what the PDF draws)… */
  cutline: BezierLoop[];
  /** …and the same curves flattened (what collision tests and measurements use). */
  cutlineFlat: Poly[];
  bleed: Poly[];
  keepout: Poly[];
  bounds: Box;
  keepoutBounds: Box;
  stats: {
    subjectAreaMm2: number;
    cutAreaMm2: number;
    cutLengthMm: number;
    cutNodes: number;
    /** Largest distance between the smooth cut path and the traced outline, mm. */
    cutFitMm: number;
    pieces: number;
    specksRemoved: number;
    holesFilled: number;
  };
}

export interface OutlineOptions {
  /** How far beyond the cut path the keep-out zone reaches (nesting spacing / 2, or the bleed if larger). */
  keepoutMm: number;
  mmPerPx?: number;
}

const perimeter = (p: Poly) => p.reduce((s, q, i) => s + Math.hypot(p[(i + 1) % p.length].x - q.x, p[(i + 1) % p.length].y - q.y), 0);

/** Clockwise on a y-down page for outer shapes: gives the PDF writer one winding to expect. */
function orient(p: Poly): Poly {
  return signedArea(p) < 0 ? p.slice().reverse() : p;
}

/**
 * The distance field is computed on a grid that extends at least this far (mm) beyond the cut path, however
 * small the nesting keep-out is. That makes the cut path itself depend ONLY on the artwork and its settings:
 * the same picture always gives the same cut path (to the last digit), whatever spacing a later order uses.
 */
export const GRID_FAR_MM = 8;

export function buildStickerOutlines(art: Raster, widthMm: number, heightMm: number, cfg: StickerConfig, opts: OutlineOptions): StickerOutlines {
  const cutLevel = cfg.borderMm + cfg.cutMarginMm;
  const farLevel = Math.max(GRID_FAR_MM, opts.keepoutMm, cfg.bleedMm);
  const subject = buildSubjectField({
    alpha: alphaPlane(art.data, art.width, art.height),
    alphaWidth: art.width,
    alphaHeight: art.height,
    widthMm,
    heightMm,
    alphaThreshold: cfg.alphaThreshold,
    speckMm2: cfg.speckMm2,
    maxLevelMm: cutLevel + farLevel + cfg.smoothMm,
    mmPerPx: opts.mmPerPx,
  });
  const s = subject.field.s;
  const tol = Math.max(0.03, s * 0.35);
  const clean = (loops: Poly[], t = tol) => loops.map((l) => orient(simplifyClosed(l, t))).filter((l) => l.length >= 3);

  const artwork = clean(subject.field.contour(0));
  const border = cfg.borderMm > 0 ? clean(subject.field.contour(cfg.borderMm)) : artwork;

  const region = buildRegionField(subject.field, cutLevel, cfg.smoothMm);
  const fits = region
    .contour(0)
    .map((l) => orient(l))
    .filter((l) => l.length >= 3)
    .map((l) => fitOutline(l, tol));
  const cutline = fits.map((f) => f.loop);
  const cutlineFlat = fits.map((f) => f.flat);
  const bleed = clean(region.contour(cfg.bleedMm));
  const keepout = clean(region.contour(opts.keepoutMm));

  const bounds = polysBounds(cutlineFlat.length ? cutlineFlat : artwork);
  const keepoutBounds = keepout.length ? polysBounds(keepout) : bounds;
  let cutArea = 0;
  for (const p of cutlineFlat) cutArea += Math.abs(signedArea(p));
  return {
    widthMm,
    heightMm,
    keepoutMm: opts.keepoutMm,
    artwork,
    border,
    cutline,
    cutlineFlat,
    bleed,
    keepout,
    bounds,
    keepoutBounds,
    stats: {
      subjectAreaMm2: subject.subjectAreaMm2,
      cutAreaMm2: cutArea,
      cutLengthMm: cutlineFlat.reduce((a, p) => a + perimeter(p), 0),
      cutNodes: cutline.reduce((a, b) => a + b.segs.length, 0),
      cutFitMm: fits.reduce((m, f) => Math.max(m, f.deviation), 0),
      pieces: cutline.length,
      specksRemoved: subject.specksRemoved,
      holesFilled: subject.holesFilled,
    },
  };
}

export { polyBounds };
