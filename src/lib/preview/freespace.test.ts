import { describe, expect, it } from "vitest";
import {
  boxBlur,
  dilate,
  detectFlatMask,
  erode,
  integral,
  largestFreeRect,
  luminance,
  maskArea,
  newMask,
  occupy,
  regionGrow,
  removeSmallComponents,
  sobelMagnitude,
} from "./freespace";

/** A tiny deterministic PRNG so the "photos" are reproducible. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
  /** "flat" fills a colour, "busy" fills random noise. */
  kind: "flat" | "busy";
  rgb?: [number, number, number];
}

/** A synthetic room: smooth wall with a gentle light gradient plus blocks. */
function room(width: number, height: number, blocks: Block[], wall: [number, number, number] = [200, 190, 175]) {
  const rand = rng(7);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const shade = 1 - 0.12 * (x / width); // light falls off across the wall
      const noise = (rand() - 0.5) * 3; // sensor noise
      data[i] = wall[0] * shade + noise;
      data[i + 1] = wall[1] * shade + noise;
      data[i + 2] = wall[2] * shade + noise;
      data[i + 3] = 255;
    }
  }
  for (const b of blocks) {
    for (let y = b.y; y < b.y + b.h; y++) {
      for (let x = b.x; x < b.x + b.w; x++) {
        const i = (y * width + x) * 4;
        if (b.kind === "flat") {
          [data[i], data[i + 1], data[i + 2]] = b.rgb ?? [40, 40, 50];
        } else {
          const v = rand() * 255;
          data[i] = v;
          data[i + 1] = rand() * 255;
          data[i + 2] = v;
        }
      }
    }
  }
  return data;
}

describe("image primitives", () => {
  it("computes luma and blurs without changing a flat image", () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);
    const l = luminance(rgba, 2, 1);
    expect(l[0]).toBeCloseTo(255, 3);
    expect(l[1]).toBe(0);
    const flat = new Float32Array(100).fill(80);
    expect(Array.from(boxBlur(flat, 10, 10, 3)).every((v) => Math.abs(v - 80) < 1e-4)).toBe(true);
  });

  it("finds edges and ignores smooth areas", () => {
    const w = 20;
    const h = 10;
    const g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = x < 10 ? 0 : 200;
    const m = sobelMagnitude(g, w, h);
    expect(m[5 * w + 2]).toBe(0);
    expect(m[5 * w + 10]).toBeGreaterThan(40);
  });

  it("erodes and dilates", () => {
    const m = newMask(11, 11);
    for (let y = 3; y < 8; y++) for (let x = 3; x < 8; x++) m.data[y * 11 + x] = 1;
    expect(maskArea(erode(m, 1))).toBe(9);
    expect(maskArea(dilate(m, 1))).toBe(49);
    expect(maskArea(removeSmallComponents(m, 26))).toBe(0);
    expect(maskArea(removeSmallComponents(m, 25))).toBe(25);
  });

  it("builds a correct summed-area table", () => {
    const m = newMask(4, 3, 1);
    expect(integral(m)[(3 + 0) * 5 + 4]).toBe(12);
  });
});

describe("largestFreeRect", () => {
  it("finds the biggest rectangle of the requested proportions", () => {
    const m = newMask(100, 80, 1);
    const r = largestFreeRect(m, 1)!;
    expect(r.width).toBe(80);
    expect(r.height).toBe(80);
    const wide = largestFreeRect(m, 2)!;
    expect(wide.width).toBe(100);
    expect(wide.height).toBe(50);
  });

  it("works around an obstacle and never overlaps it", () => {
    const m = newMask(100, 80, 1);
    for (let y = 0; y < 80; y++) for (let x = 40; x < 60; x++) m.data[y * 100 + x] = 0; // a pillar down the middle
    const r = largestFreeRect(m, 0.75)!;
    expect(r).not.toBeNull();
    const overlapsPillar = r.x < 60 && r.x + r.width > 40;
    expect(overlapsPillar).toBe(false);
    expect(r.width / r.height).toBeCloseTo(0.75, 1);
  });

  it("uses only a fraction when asked, near the preferred spot", () => {
    const m = newMask(100, 100, 1);
    const r = largestFreeRect(m, 1, { fraction: 0.4, prefer: { x: 20, y: 30 } })!;
    expect(r.width).toBe(40);
    expect(Math.abs(r.x + r.width / 2 - 20)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.y + r.height / 2 - 30)).toBeLessThanOrEqual(1);
  });

  it("returns null when nothing fits", () => {
    expect(largestFreeRect(newMask(50, 50, 0), 1)).toBeNull();
    const m = newMask(50, 50, 1);
    expect(largestFreeRect(m, -1)).toBeNull();
  });

  it("hands out different spots to successive items", () => {
    let m = newMask(200, 100, 1);
    const first = largestFreeRect(m, 1, { fraction: 0.6 })!;
    m = occupy(m, first, 4);
    const second = largestFreeRect(m, 1, { fraction: 0.6 })!;
    const overlap = first.x < second.x + second.width && second.x < first.x + first.width && first.y < second.y + second.height && second.y < first.y + first.height;
    expect(overlap).toBe(false);
  });
});

describe("detectFlatMask on a synthetic room", () => {
  const w = 240;
  const h = 180;
  const rgba = room(w, h, [
    { x: 150, y: 90, w: 70, h: 70, kind: "busy" }, // a plant
    { x: 20, y: 110, w: 90, h: 60, kind: "flat", rgb: [40, 42, 60] }, // a dark sofa
  ]);
  const mask = detectFlatMask(rgba, w, h);

  it("keeps the wall and drops the busy plant", () => {
    const at = (x: number, y: number) => mask.data[y * w + x];
    expect(at(60, 30)).toBe(1); // open wall
    expect(at(185, 125)).toBe(0); // middle of the plant
    expect(maskArea(mask)).toBeGreaterThan(w * h * 0.25);
  });

  it("finds a poster-sized rectangle on the clean wall, away from the plant", () => {
    const r = largestFreeRect(mask, 0.75, { fraction: 0.6 })!;
    expect(r).not.toBeNull();
    const overlapsPlant = r.x < 220 && r.x + r.width > 150 && r.y < 160 && r.y + r.height > 90;
    expect(overlapsPlant).toBe(false);
    expect(r.height).toBeGreaterThan(h * 0.25);
  });
});

describe("regionGrow", () => {
  it("spreads over a smoothly shaded wall but stops at a different colour", () => {
    const w = 120;
    const h = 90;
    const rgba = room(w, h, [{ x: 70, y: 0, w: 50, h: 90, kind: "flat", rgb: [30, 80, 160] }]);
    const grown = regionGrow(rgba, w, h, { x: 20, y: 40 }, 40);
    expect(grown.data[40 * w + 30]).toBe(1);
    expect(grown.data[40 * w + 100]).toBe(0);
    expect(maskArea(grown)).toBeGreaterThan(w * h * 0.35);
  });
});
