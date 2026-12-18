import { describe, expect, it } from "vitest";
import {
  affineFromTriangles,
  applyHomography,
  degToRad,
  invertHomography,
  isConvexQuad,
  isUsableQuad,
  keepQuadReachable,
  moveCorner,
  pointInQuad,
  pt,
  quadArea,
  quadBounds,
  quadCentroid,
  quadFromCenter,
  quadFromRect,
  quadHeight,
  quadRotation,
  quadWidth,
  rectifyQuad,
  rotateQuad,
  scaleQuad,
  setQuadRotation,
  setQuadWidth,
  solveHomography,
  translateQuad,
  unitQuad,
  type Point,
  type Quad,
} from "./geometry";

const near = (a: Point, b: Point, eps = 1e-6) => {
  expect(a.x).toBeCloseTo(b.x, 5);
  expect(a.y).toBeCloseTo(b.y, 5);
  void eps;
};

describe("quad construction", () => {
  it("builds rectangles clockwise from the top-left", () => {
    const q = quadFromRect(10, 20, 100, 50);
    expect(q[0]).toEqual(pt(10, 20));
    expect(q[2]).toEqual(pt(110, 70));
    expect(quadWidth(q)).toBe(100);
    expect(quadHeight(q)).toBe(50);
    expect(quadArea(q)).toBe(5000);
    expect(isConvexQuad(q)).toBe(true);
  });

  it("builds a rotated rectangle around its centre", () => {
    const q = quadFromCenter(200, 100, 80, 40, degToRad(90));
    near(quadCentroid(q), pt(200, 100));
    expect(quadWidth(q)).toBeCloseTo(80, 6);
    expect(quadHeight(q)).toBeCloseTo(40, 6);
    expect(quadRotation(q)).toBeCloseTo(degToRad(90), 6);
  });
});

describe("transforms", () => {
  const q = quadFromRect(100, 100, 60, 40);

  it("translates, scales and rotates about the centre", () => {
    const moved = translateQuad(q, 5, -7);
    near(quadCentroid(moved), pt(135, 113));
    const scaled = scaleQuad(q, 2);
    near(quadCentroid(scaled), quadCentroid(q));
    expect(quadWidth(scaled)).toBeCloseTo(120, 6);
    const turned = rotateQuad(q, degToRad(30));
    near(quadCentroid(turned), quadCentroid(q));
    expect(quadWidth(turned)).toBeCloseTo(60, 6);
    expect(quadRotation(turned)).toBeCloseTo(degToRad(30), 6);
  });

  it("sets an absolute width and rotation", () => {
    const wide = setQuadWidth(q, 300);
    expect(quadWidth(wide)).toBeCloseTo(300, 6);
    expect(quadHeight(wide)).toBeCloseTo(200, 6);
    const turned = setQuadRotation(q, degToRad(-20));
    expect(quadRotation(turned)).toBeCloseTo(degToRad(-20), 6);
    expect(quadWidth(turned)).toBeCloseTo(60, 6);
  });

  it("resets perspective to the same-sized rectangle", () => {
    const skewed: Quad = [pt(0, 0), pt(100, 10), pt(90, 80), pt(5, 70)];
    const flat = rectifyQuad(skewed);
    near(quadCentroid(flat), quadCentroid(skewed));
    expect(quadWidth(flat)).toBeCloseTo(quadWidth(skewed), 6);
    expect(quadHeight(flat)).toBeCloseTo(quadHeight(skewed), 6);
    // opposite edges are parallel again
    expect(flat[1].x - flat[0].x).toBeCloseTo(flat[2].x - flat[3].x, 6);
    expect(flat[1].y - flat[0].y).toBeCloseTo(flat[2].y - flat[3].y, 6);
  });

  it("computes bounds and hit-tests", () => {
    const skewed: Quad = [pt(10, 10), pt(110, 30), pt(100, 120), pt(0, 90)];
    expect(quadBounds(skewed)).toEqual({ x: 0, y: 10, width: 110, height: 110 });
    expect(pointInQuad(pt(50, 60), skewed)).toBe(true);
    expect(pointInQuad(pt(5, 5), skewed)).toBe(false);
    expect(pointInQuad(pt(300, 300), skewed)).toBe(false);
  });
});

describe("validity", () => {
  it("rejects bow-ties, mirrored and tiny quads", () => {
    const bowtie: Quad = [pt(0, 0), pt(100, 100), pt(100, 0), pt(0, 100)];
    expect(isConvexQuad(bowtie)).toBe(false);
    const mirrored: Quad = [pt(100, 0), pt(0, 0), pt(0, 100), pt(100, 100)];
    expect(isConvexQuad(mirrored)).toBe(false);
    const concave: Quad = [pt(0, 0), pt(100, 0), pt(40, 40), pt(0, 100)];
    expect(isConvexQuad(concave)).toBe(false);
    expect(isUsableQuad(quadFromRect(0, 0, 3, 100))).toBe(false);
    expect(isUsableQuad(quadFromRect(0, 0, 100, 100))).toBe(true);
  });

  it("refuses a corner move that would break the quad, and accepts a good one", () => {
    const q = quadFromRect(100, 100, 100, 100);
    expect(moveCorner(q, 2, pt(50, 50))).toBe(q); // dragged past the opposite corner
    const ok = moveCorner(q, 2, pt(240, 220));
    expect(ok[2]).toEqual(pt(240, 220));
    expect(ok[0]).toEqual(q[0]);
  });

  it("keeps an item reachable inside the photo", () => {
    const q = quadFromRect(900, 20, 100, 100);
    const kept = keepQuadReachable(q, { width: 800, height: 600 });
    expect(quadCentroid(kept).x).toBeLessThanOrEqual(800);
    expect(keepQuadReachable(quadFromRect(10, 10, 50, 50), { width: 800, height: 600 })).toEqual(quadFromRect(10, 10, 50, 50));
  });
});

describe("homography", () => {
  const dst: Quad = [pt(120, 80), pt(420, 110), pt(380, 330), pt(90, 290)];

  it("maps the unit square corners exactly onto the destination quad", () => {
    const h = solveHomography(unitQuad(), dst);
    expect(h).not.toBeNull();
    unitQuad().forEach((p, i) => near(applyHomography(h!, p), dst[i]));
  });

  it("is perspective-correct: the centre of the square is the intersection of the diagonals", () => {
    const h = solveHomography(unitQuad(), dst)!;
    const centre = applyHomography(h, pt(0.5, 0.5));
    // intersection of diagonals 0-2 and 1-3
    const [p0, p1, p2, p3] = dst;
    const d1 = pt(p2.x - p0.x, p2.y - p0.y);
    const d2 = pt(p3.x - p1.x, p3.y - p1.y);
    const t = ((p1.x - p0.x) * d2.y - (p1.y - p0.y) * d2.x) / (d1.x * d2.y - d1.y * d2.x);
    near(centre, pt(p0.x + t * d1.x, p0.y + t * d1.y));
  });

  it("inverts", () => {
    const h = solveHomography(unitQuad(), dst)!;
    const inv = invertHomography(h)!;
    for (const p of [pt(0.2, 0.7), pt(0.9, 0.1), pt(0.5, 0.5)]) near(applyHomography(inv, applyHomography(h, p)), p);
  });

  it("returns null for a degenerate mapping", () => {
    const flat: Quad = [pt(0, 0), pt(10, 0), pt(20, 0), pt(30, 0)];
    expect(solveHomography(unitQuad(), flat)).toBeNull();
  });
});

describe("affine from triangles", () => {
  it("maps source triangle corners to destination corners", () => {
    const src: [Point, Point, Point] = [pt(3, 4), pt(40, 8), pt(12, 55)];
    const dst: [Point, Point, Point] = [pt(100, 100), pt(180, 120), pt(90, 210)];
    const t = affineFromTriangles(src, dst)!;
    const apply = (p: Point) => pt(t[0] * p.x + t[2] * p.y + t[4], t[1] * p.x + t[3] * p.y + t[5]);
    src.forEach((p, i) => near(apply(p), dst[i]));
  });

  it("returns null for a degenerate triangle", () => {
    expect(affineFromTriangles([pt(0, 0), pt(1, 1), pt(2, 2)], [pt(0, 0), pt(1, 0), pt(0, 1)])).toBeNull();
  });
});
