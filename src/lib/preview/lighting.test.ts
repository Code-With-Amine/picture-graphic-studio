import { describe, expect, it } from "vitest";
import { quadFromRect } from "./geometry";
import { blurGrid, buildLightmap, estimateLightDirection, gridFromRGBA, roomBrightness, shadowDirection, smoothstep, type LightGrid } from "./lighting";

/** Builds a grid from a function giving [r,g,b] (0–255) per cell. */
function grid(width: number, height: number, f: (x: number, y: number) => [number, number, number]): LightGrid {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = f(x, y);
      const i = (y * width + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    }
  }
  return gridFromRGBA(rgba, width, height);
}

const photo = { width: 960, height: 720 };
const cell = (m: { rgba: Uint8ClampedArray; width: number }, x: number, y: number) => {
  const i = (y * m.width + x) * 4;
  return [m.rgba[i], m.rgba[i + 1], m.rgba[i + 2]];
};

describe("smoothstep", () => {
  it("is 0 below, 1 above and smooth between", () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5, 6);
  });
});

describe("estimateLightDirection", () => {
  it("points toward the brighter side", () => {
    const left = estimateLightDirection(grid(48, 36, (x) => [255 - x * 4, 255 - x * 4, 255 - x * 4]));
    expect(Math.abs(Math.abs(left.angleDeg) - 180)).toBeLessThan(15); // toward the left
    expect(left.strength).toBeGreaterThan(0.2);

    const below = estimateLightDirection(grid(48, 36, (_x, y) => [60 + y * 5, 60 + y * 5, 60 + y * 5]));
    expect(below.angleDeg).toBeGreaterThan(70);
    expect(below.angleDeg).toBeLessThan(110);
  });

  it("falls back to a window up on the left when the light is even", () => {
    const flat = estimateLightDirection(grid(48, 36, () => [180, 180, 180]));
    expect(flat.angleDeg).toBe(-135);
    expect(flat.strength).toBeLessThan(0.04);
  });

  it("turns an angle into the shadow's direction", () => {
    const toLeft = shadowDirection(180);
    expect(toLeft.x).toBeCloseTo(1, 6); // light from the left → shadow falls to the right
    expect(toLeft.y).toBeCloseTo(0, 6);
    const fromAbove = shadowDirection(-90);
    expect(fromAbove.y).toBeCloseTo(1, 6); // light from above → shadow falls down
  });
});

describe("buildLightmap", () => {
  const w = 96;
  const h = 72;
  // Bright on the left, darker toward the right.
  const gradient = blurGrid(grid(w, h, (x) => [230 - x, 225 - x, 215 - x]), 3);
  const quad = quadFromRect(240, 180, 480, 360);

  it("returns pure white (no change) at zero strength", () => {
    const m = buildLightmap(gradient, quad, photo, 0);
    expect(Array.from(m.rgba.slice(0, 12))).toEqual([255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
  });

  it("keeps the brightest area near the artwork's own colours and darkens the dim side", () => {
    const m = buildLightmap(gradient, quad, photo, 1);
    const [bright] = cell(m, 24, 36);
    const [dim] = cell(m, 70, 36);
    expect(bright).toBeGreaterThan(dim);
    expect(bright).toBeGreaterThan(200);
    expect(dim).toBeGreaterThan(60); // never goes to black
  });

  it("dims the whole print in a dark room but not in a bright one", () => {
    const dark = buildLightmap(blurGrid(grid(w, h, () => [30, 30, 32]), 3), quad, photo, 1);
    const bright = buildLightmap(blurGrid(grid(w, h, () => [235, 235, 235]), 3), quad, photo, 1);
    expect(cell(dark, 48, 36)[0]).toBeLessThan(cell(bright, 48, 36)[0] - 40);
    expect(dark.brightness).toBeLessThan(bright.brightness);
  });

  it("does not mistake dark paint in a bright room for a dim room", () => {
    // Same dark wall behind the print; in one photo the rest of the room is bright (window, ceiling).
    const darkWall = (x: number, y: number): [number, number, number] => (x > 20 && x < 76 && y > 12 && y < 60 ? [38, 44, 70] : [30, 30, 32]);
    const brightRoom = (x: number, y: number): [number, number, number] => (x < 12 ? [245, 245, 240] : darkWall(x, y));
    const dimRoom = blurGrid(grid(w, h, darkWall), 3);
    const sunnyRoom = blurGrid(grid(w, h, brightRoom), 3);
    const dim = buildLightmap(dimRoom, quad, photo, 1);
    const sunny = buildLightmap(sunnyRoom, quad, photo, 1);
    expect(roomBrightness(sunnyRoom)).toBeGreaterThan(roomBrightness(dimRoom));
    expect(cell(sunny, 48, 36)[2]).toBeGreaterThan(cell(dim, 48, 36)[2] + 40);
  });

  it("never lets an object behind the print darken it by more than about half", () => {
    // A black sofa in the middle of an otherwise bright wall.
    const withSofa = blurGrid(grid(w, h, (x, y) => (x > 30 && x < 66 && y > 30 && y < 50 ? [10, 10, 10] : [235, 232, 225])), 2);
    const m = buildLightmap(withSofa, quad, photo, 1);
    expect(cell(m, 48, 40)[0]).toBeGreaterThanOrEqual(110);
  });

  it("picks up a warm cast from the surroundings", () => {
    const warm = buildLightmap(blurGrid(grid(w, h, () => [240, 200, 140]), 3), quad, photo, 1);
    const [r, g, b] = cell(warm, 48, 36);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(Math.max(r, g, b)).toBeLessThanOrEqual(255);
  });

  it("copes with an item smaller than one grid cell", () => {
    const tiny = quadFromRect(500, 400, 3, 3);
    const m = buildLightmap(gradient, tiny, photo, 1);
    expect(m.rgba[3]).toBe(255);
    expect(Number.isFinite(m.brightness)).toBe(true);
  });
});
