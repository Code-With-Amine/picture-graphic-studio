import { describe, expect, it } from "vitest";
import { classifyLoops, marchingSquares } from "@/lib/print/contour";
import { blurField, distanceToFeatures, signedDistance } from "@/lib/print/edt";
import { area, flattenLoop, maxDeviation, polygonDistance, selfIntersects, signedArea, type Poly } from "@/lib/print/polygon";
import { buildStickerOutlines } from "@/lib/print/sticker";
import { DEFAULT_STICKER_CONFIG, type StickerConfig } from "@/lib/print/types";
import { barArt, characterArt, circleArt, ringArt, speckArt, squareArt, starArt, twoBlobsArt } from "./fixtures";

const cfg = (over: Partial<StickerConfig> = {}): StickerConfig => ({ ...DEFAULT_STICKER_CONFIG, ...over });

/** Smallest distance from any vertex of `a` to the outline of `b`. */
function minVertexDistance(a: Poly, b: Poly): number {
  let best = Infinity;
  for (const p of a) {
    for (let i = 0; i < b.length; i++) {
      const q = b[i];
      const r = b[(i + 1) % b.length];
      const dx = r.x - q.x;
      const dy = r.y - q.y;
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(q.x + t * dx - p.x, q.y + t * dy - p.y));
    }
  }
  return best;
}

describe("distance transform", () => {
  it("measures straight-line distances to the nearest feature", () => {
    const w = 9;
    const h = 5;
    const f = new Uint8Array(w * h);
    f[2 * w + 4] = 1; // a single feature in the middle
    const d = distanceToFeatures(f, w, h);
    expect(d[2 * w + 4]).toBe(0);
    expect(d[2 * w + 7]).toBeCloseTo(3, 4);
    expect(d[0 * w + 4]).toBeCloseTo(2, 4);
    expect(d[0 * w + 7]).toBeCloseTo(Math.hypot(3, 2), 4);
    expect(d[4 * w + 0]).toBeCloseTo(Math.hypot(4, 2), 4);
  });

  it("reports a huge distance when there is no feature at all", () => {
    expect(distanceToFeatures(new Uint8Array(12), 4, 3)[5]).toBeGreaterThan(1e5);
  });

  it("gives a signed field that is negative inside and zero half-way across the edge", () => {
    const w = 20;
    const m = new Uint8Array(w * w);
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) m[y * w + x] = 1;
    const s = signedDistance(m, w, w);
    expect(s[10 * w + 10]).toBeLessThan(-4);
    expect(s[10 * w + 4]).toBeCloseTo(0.5, 4); // first outside pixel
    expect(s[10 * w + 5]).toBeCloseTo(-0.5, 4); // first inside pixel
  });

  it("blurs without changing the average level of a flat field", () => {
    const f = new Float32Array(100).fill(3);
    const b = blurField(f, 10, 10, 1.2);
    expect(b[55]).toBeCloseTo(3, 4);
  });
});

describe("marching squares", () => {
  it("traces a circle's distance field into one closed loop of the right size", () => {
    const w = 120;
    const f = new Float32Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) f[y * w + x] = Math.hypot(x - 60, y - 60) - 30;
    const loops = marchingSquares(f, w, w, 0);
    expect(loops).toHaveLength(1);
    expect(area(loops[0])).toBeCloseTo(Math.PI * 900, -1);
    const grown = marchingSquares(f, w, w, 10);
    expect(area(grown[0])).toBeCloseTo(Math.PI * 1600, -1);
  });

  it("separates outer boundaries from holes", () => {
    const w = 140;
    const f = new Float32Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - 70, y - 70);
      f[y * w + x] = Math.max(r - 50, 25 - r); // a ring
    }
    const { outer, holes } = classifyLoops(marchingSquares(f, w, w, 0));
    expect(outer).toHaveLength(1);
    expect(holes).toHaveLength(1);
  });
});

describe("sticker outlines", () => {
  it("offsets a disc outward by exactly border + margin, with a smooth Bézier cut path", () => {
    const art = circleArt(800);
    const o = buildStickerOutlines(art, 50, 50, cfg({ borderMm: 2, cutMarginMm: 0.5, bleedMm: 1 }), { keepoutMm: 1.5 });
    expect(o.cutline).toHaveLength(1);
    // The artwork disc has radius 20 mm (400/1000 × 50); the cut sits at 22.5 mm.
    // (the distance transform runs on a 0.1 mm grid, so the offset is exact to about ±0.1 mm)
    expect(Math.abs(area(o.cutlineFlat[0]) / (Math.PI * 22.5 ** 2) - 1)).toBeLessThan(0.012);
    const radii = o.cutlineFlat[0].map((p) => Math.hypot(p.x - 25, p.y - 25));
    expect(Math.min(...radii)).toBeGreaterThan(22.5 - 0.12);
    expect(Math.max(...radii)).toBeLessThan(22.5 + 0.12);
    // fewer nodes than a polyline, and the smooth path stays on the traced outline
    expect(o.stats.cutNodes).toBeLessThan(260);
    expect(selfIntersects(o.cutlineFlat[0])).toBe(false);
  });

  it("keeps the nested order: artwork inside border inside cut path inside bleed inside keep-out", () => {
    const o = buildStickerOutlines(starArt(900), 60, 60, cfg(), { keepoutMm: 2 });
    const a = area(o.artwork[0]);
    const b = area(o.border[0]);
    const c = area(o.cutlineFlat[0]);
    const d = area(o.bleed[0]);
    const e = area(o.keepout[0]);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(c).toBeLessThan(d);
    expect(d).toBeLessThan(e);
  });

  it("stays at the configured distance from a complex silhouette everywhere", () => {
    const o = buildStickerOutlines(characterArt(1000), 80, 80, cfg({ borderMm: 2, cutMarginMm: 0.5, smoothMm: 1 }), { keepoutMm: 1.5 });
    expect(o.stats.pieces).toBe(1);
    const cut = o.cutlineFlat[0];
    expect(selfIntersects(cut)).toBe(false);
    // every point of the artwork outline is at least border+margin inside the cut path…
    const d = minVertexDistance(o.artwork[0], cut);
    expect(d).toBeGreaterThan(2.5 - 0.2);
    // …and the cut path never wanders further than that plus the smoothing of narrow gaps
    expect(minVertexDistance(cut, o.artwork[0])).toBeGreaterThan(2.5 - 0.2);
    // the smooth path follows the traced outline to well under a tenth of a millimetre
    const dense = o.cutlineFlat[0];
    const coarse = flattenLoop(o.cutline[0], 0.05);
    expect(maxDeviation(coarse, dense)).toBeLessThan(0.06);
  });

  it("joins pieces that are closer than the offsets and keeps distant ones apart", () => {
    const near = buildStickerOutlines(twoBlobsArt(40, 1000), 100, 100, cfg(), { keepoutMm: 1.5 }); // 4 mm apart, offset 2.5 mm each
    expect(near.stats.pieces).toBe(1);
    const far = buildStickerOutlines(twoBlobsArt(200, 1000), 100, 100, cfg(), { keepoutMm: 1.5 }); // 20 mm apart
    expect(far.stats.pieces).toBe(2);
    expect(polygonDistance(far.cutlineFlat[0], far.cutlineFlat[1])).toBeGreaterThan(14);
  });

  it("ignores holes: a ring gets one outer cut path", () => {
    const o = buildStickerOutlines(ringArt(800), 70, 70, cfg(), { keepoutMm: 1.5 });
    expect(o.cutline).toHaveLength(1);
    expect(o.stats.holesFilled).toBeGreaterThan(0);
  });

  it("ignores dust specks when shaping the outline", () => {
    const o = buildStickerOutlines(speckArt(1000), 100, 100, cfg(), { keepoutMm: 1.5 });
    expect(o.stats.pieces).toBe(1);
    expect(o.stats.specksRemoved).toBe(1);
    expect(o.bounds.minX).toBeGreaterThan(15); // the speck at the corner is not in the bounds
  });

  it("rounds the corners of a square cut path to at least the smoothing radius", () => {
    const o = buildStickerOutlines(squareArt(800), 40, 40, cfg({ borderMm: 0, cutMarginMm: 0, bleedMm: 0, smoothMm: 3 }), { keepoutMm: 1 });
    const cut = o.cutlineFlat[0];
    // a sharp corner would pass through (0,0); a 3 mm radius stays ≈ 3·(√2−1) = 1.24 mm away from it
    const nearest = Math.min(...cut.map((p) => Math.hypot(p.x, p.y)));
    expect(nearest).toBeGreaterThan(1.0);
    expect(nearest).toBeLessThan(1.5);
    // but the straight sides are untouched
    expect(Math.min(...cut.map((p) => p.x))).toBeCloseTo(0, 0);
  });

  it("does not bulge on long straight edges between short arcs", () => {
    // a 200 × 20 mm rounded bar: the cut path must stay exactly border+margin (2.5 mm) from the bar
    const o = buildStickerOutlines(barArt(1200), 200, 20, cfg({ borderMm: 2, cutMarginMm: 0.5 }), { keepoutMm: 1.5 });
    expect(o.stats.cutFitMm).toBeLessThan(0.12);
    const b = o.bounds;
    expect(b.minY).toBeGreaterThan(-2.5 - 0.15);
    expect(b.maxY).toBeLessThan(22.5 + 0.15);
    expect(b.minX).toBeGreaterThan(-2.5 - 0.15);
    expect(b.maxX).toBeLessThan(202.5 + 0.15);
    // and the keep-out zone really encloses the cut path with the requested room
    expect(minVertexDistance(o.cutlineFlat[0], o.keepout[0])).toBeGreaterThan(1.5 - 0.15);
  });

  it("is deterministic", () => {
    const run = () => buildStickerOutlines(characterArt(700), 60, 60, cfg(), { keepoutMm: 1.5 });
    const a = run();
    const b = run();
    expect(JSON.stringify(a.cutline)).toBe(JSON.stringify(b.cutline));
    expect(signedArea(a.cutlineFlat[0])).toBe(signedArea(b.cutlineFlat[0]));
  });
});
