import { describe, expect, it } from "vitest";
import { newMask } from "./freespace";
import { applyHomography, pt, quadBounds, quadCentroid, quadFromRect, quadHeight, quadWidth, solveHomography, unitQuad, type Quad } from "./geometry";
import { autoPlace, isPlausibleSurface, orderQuadPoints, placeInQuad, suggestFreeSpots, suppressOverlaps, type Detection, type Surface } from "./surfaces";

const photo = { width: 1000, height: 800 };

describe("orderQuadPoints", () => {
  it("orders shuffled corners top-left, top-right, bottom-right, bottom-left", () => {
    const corners = [pt(300, 400), pt(100, 100), pt(310, 90), pt(90, 410)];
    const [tl, tr, br, bl] = orderQuadPoints(corners);
    expect(tl).toEqual(pt(100, 100));
    expect(tr).toEqual(pt(310, 90));
    expect(br).toEqual(pt(300, 400));
    expect(bl).toEqual(pt(90, 410));
  });

  it("rejects the wrong number of points", () => {
    expect(() => orderQuadPoints([pt(0, 0)])).toThrow();
  });
});

describe("isPlausibleSurface", () => {
  it("accepts a rectangle-like shape and rejects slivers, specks and wild shapes", () => {
    expect(isPlausibleSurface(quadFromRect(100, 100, 300, 200), photo)).toBe(true);
    expect(isPlausibleSurface(quadFromRect(100, 100, 600, 40), photo)).toBe(false); // sliver
    expect(isPlausibleSurface(quadFromRect(100, 100, 20, 20), photo)).toBe(false); // speck
    expect(isPlausibleSurface(quadFromRect(0, 0, 1000, 800), photo)).toBe(false); // the whole photo
    const wild: Quad = [pt(100, 100), pt(400, 100), pt(120, 130), pt(100, 300)];
    expect(isPlausibleSurface(wild, photo)).toBe(false);
  });

  it("accepts a strongly foreshortened wall", () => {
    const wall: Quad = [pt(100, 80), pt(600, 160), pt(600, 520), pt(100, 640)];
    expect(isPlausibleSurface(wall, photo)).toBe(true);
  });
});

describe("suppressOverlaps", () => {
  const s = (id: string, x: number, score: number): Surface => ({ id, kind: "object", label: id, quad: quadFromRect(x, 100, 200, 150), score });
  it("keeps the best of near-duplicates and everything that is clearly separate", () => {
    const kept = suppressOverlaps([s("a", 100, 5), s("b", 110, 9), s("c", 600, 1)]);
    expect(kept.map((k) => k.id).sort()).toEqual(["b", "c"]);
  });
});

describe("placeInQuad", () => {
  it("fits an item of matching proportions at the requested fill, centred", () => {
    const surface = quadFromRect(200, 100, 400, 300);
    const placed = placeInQuad(surface, 400 / 300, 0.5);
    expect(quadWidth(placed)).toBeCloseTo(200, 4);
    expect(quadHeight(placed)).toBeCloseTo(150, 4);
    expect(quadCentroid(placed).x).toBeCloseTo(400, 4);
    expect(quadCentroid(placed).y).toBeCloseTo(250, 4);
  });

  it("limits a wide item by the surface's width and a tall one by its height", () => {
    const surface = quadFromRect(0, 0, 400, 400);
    const wide = placeInQuad(surface, 2, 0.8);
    expect(quadWidth(wide)).toBeCloseTo(320, 4);
    expect(quadHeight(wide)).toBeCloseTo(160, 4);
    const tall = placeInQuad(surface, 0.5, 0.8);
    expect(quadHeight(tall)).toBeCloseTo(320, 4);
    expect(quadWidth(tall)).toBeCloseTo(160, 4);
  });

  it("inherits the surface's perspective", () => {
    const surface: Quad = [pt(100, 100), pt(500, 140), pt(480, 420), pt(120, 400)];
    const placed = placeInQuad(surface, 1, 0.5);
    // Seen in the surface's own (unit square) coordinates the item is an axis-aligned,
    // centred rectangle — i.e. it follows the surface's perspective exactly.
    const h = solveHomography(surface, unitQuad())!;
    const unit = placed.map((p) => applyHomography(h, p));
    expect(unit[0].y).toBeCloseTo(unit[1].y, 6);
    expect(unit[3].y).toBeCloseTo(unit[2].y, 6);
    expect(unit[0].x).toBeCloseTo(unit[3].x, 6);
    expect(unit[1].x).toBeCloseTo(unit[2].x, 6);
    expect(unit[0].x + unit[2].x).toBeCloseTo(1, 6);
    expect(unit[0].y + unit[2].y).toBeCloseTo(1, 6);
    // …and it fills exactly half of the surface along the tighter side
    const unitW = unit[1].x - unit[0].x;
    const unitH = unit[3].y - unit[0].y;
    expect(Math.max(unitW, unitH)).toBeCloseTo(0.5, 6);
  });
});

describe("autoPlace", () => {
  const detection = (): Detection => ({ mask: newMask(100, 80, 1), scale: 10, objects: [] });

  it("falls back to a sensible spot without any detection", () => {
    const q = autoPlace(null, { type: "poster", aspect: 0.75, taken: [], photo });
    const b = quadBounds(q);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(photo.width);
    expect(b.y + b.height).toBeLessThanOrEqual(photo.height);
  });

  it("places posters in free wall space, scaled to photo pixels", () => {
    const q = autoPlace(detection(), { type: "poster", aspect: 0.75, taken: [], photo });
    const b = quadBounds(q);
    expect(b.width / b.height).toBeCloseTo(0.75, 1);
    expect(b.width).toBeGreaterThan(photo.width * 0.2);
    expect(b.x + b.width).toBeLessThanOrEqual(photo.width + 1);
  });

  it("keeps the second poster off the first", () => {
    const first = autoPlace(detection(), { type: "poster", aspect: 0.75, taken: [], photo });
    const second = autoPlace(detection(), { type: "poster", aspect: 0.75, taken: [first], photo });
    const a = quadBounds(first);
    const b = quadBounds(second);
    const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlap).toBe(false);
  });

  it("puts a sticker on the biggest detected object", () => {
    const lid = quadFromRect(300, 200, 400, 300);
    const d: Detection = { ...detection(), objects: [{ id: "o1", kind: "object", label: "Screen", quad: lid, score: 1 }] };
    const q = autoPlace(d, { type: "sticker", aspect: 1, taken: [], photo });
    const b = quadBounds(q);
    expect(b.x).toBeGreaterThanOrEqual(300);
    expect(b.x + b.width).toBeLessThanOrEqual(700);
    expect(b.y).toBeGreaterThanOrEqual(200);
  });
});

describe("suggestFreeSpots", () => {
  it("lists distinct wall spots, best first", () => {
    const spots = suggestFreeSpots({ mask: newMask(100, 80, 1), scale: 10, objects: [] }, 3);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots[0].label).toBe("Best wall space");
    const boxes = spots.map((s) => quadBounds(s.quad));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(overlap).toBe(false);
      }
    }
  });
});
