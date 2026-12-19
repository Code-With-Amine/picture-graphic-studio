import { describe, expect, it } from "vitest";
import { assignLabels, buildPalette, edgeMask, paletteFromRgb, paletteHex, VOID } from "@/lib/vector/quantize";
import { cleanRegions, labelComponents, majorityFilter, removeBackground, removePixelSpecks } from "@/lib/vector/segment";
import { BASE_SETTINGS } from "@/lib/vector/presets";
import { deltaE, hexToRgb, rgbToOklab } from "@/lib/vector/color";
import type { Raster } from "@/lib/vector/resample";
import { addNoise, rand } from "./harness";

function raster(w: number, h: number, fn: (x: number, y: number) => [number, number, number, number]): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), (y * w + x) * 4);
  return { width: w, height: h, data };
}

const RED: [number, number, number, number] = [220, 40, 40, 255];
const GREEN: [number, number, number, number] = [40, 170, 60, 255];
const BLUE: [number, number, number, number] = [40, 70, 200, 255];

function threeBands(w = 120, h = 90) {
  return raster(w, h, (x) => (x < w / 3 ? RED : x < (2 * w) / 3 ? GREEN : BLUE));
}

describe("palette", () => {
  it("recovers the true colours of a noisy flat picture", () => {
    const clean = threeBands();
    const noisy = addNoise({ width: clean.width, height: clean.height, data: clean.data }, 9, 3);
    const pal = buildPalette(noisy, null, { ...BASE_SETTINGS, maxColors: 12 });
    expect(pal.n).toBe(3);
    const lab = new Float32Array(3);
    const truth = [RED, GREEN, BLUE];
    for (const t of truth) {
      rgbToOklab(t[0], t[1], t[2], lab);
      let best = 1e9;
      for (let c = 0; c < pal.n; c++) best = Math.min(best, deltaE(lab, 0, pal.lab, c * 3));
      expect(best).toBeLessThan(3);
    }
  });

  it("never exceeds the maximum number of colours, and fewer colours merge more", () => {
    const r = rand(8);
    const img = raster(80, 80, () => [Math.floor(r() * 256), Math.floor(r() * 256), Math.floor(r() * 256), 255]);
    const few = buildPalette(img, null, { ...BASE_SETTINGS, maxColors: 5, colorReduction: 0 });
    expect(few.n).toBeLessThanOrEqual(5);
    const many = buildPalette(img, null, { ...BASE_SETTINGS, maxColors: 40, colorReduction: 0 });
    const merged = buildPalette(img, null, { ...BASE_SETTINGS, maxColors: 40, colorReduction: 100 });
    expect(many.n).toBeGreaterThan(merged.n);
    expect(many.n).toBeLessThanOrEqual(40);
  });

  it("uses exactly the custom palette when asked", () => {
    const pal = buildPalette(threeBands(), null, { ...BASE_SETTINGS, colorMode: "custom", customPalette: ["#000000", "#ffffff"] });
    expect(paletteHex(pal)).toEqual(["#000000", "#FFFFFF"]);
    const labels = assignLabels(threeBands(), pal, null);
    expect(new Set(labels).size).toBeLessThanOrEqual(2);
  });

  it("is deterministic", () => {
    const img = addNoise({ ...threeBands() }, 12, 7);
    const a = paletteHex(buildPalette(img, null, BASE_SETTINGS));
    const b = paletteHex(buildPalette(img, null, BASE_SETTINGS));
    expect(a).toEqual(b);
  });
});

describe("edge mask and assignment", () => {
  it("flags anti-aliased blends but not flat areas, thin cores or distinct colours", () => {
    // black | white with a 4-pixel grey ramp between them, plus a thin red line on white
    const img = raster(64, 24, (x, y) => {
      if (y >= 12) return x === 20 ? RED : [255, 255, 255, 255];
      if (x < 28) return [0, 0, 0, 255];
      if (x >= 32) return [255, 255, 255, 255];
      const v = Math.round(((x - 27) / 5) * 255);
      return [v, v, v, 255];
    });
    const m = edgeMask(img, 1);
    for (let x = 29; x <= 30; x++) expect(m[4 * 64 + x]).toBe(1); // blended pixels
    expect(m[4 * 64 + 5]).toBe(0); // flat black
    expect(m[4 * 64 + 50]).toBe(0); // flat white
    expect(m[18 * 64 + 20]).toBe(0); // the red line's core is a real colour
    expect(m[18 * 64 + 5]).toBe(0);
  });

  it("fills blended pixels from the neighbouring regions, with no invented colour", () => {
    const img = raster(64, 8, (x) => {
      if (x < 31) return [0, 0, 0, 255];
      if (x > 33) return [255, 255, 255, 255];
      const v = (x - 30) * 64;
      return [v, v, v, 255];
    });
    const pal = paletteFromRgb([
      [0, 0, 0],
      [255, 255, 255],
    ]);
    const edges = edgeMask(img, 1);
    const labels = assignLabels(img, pal, edges);
    expect(new Set(labels)).toEqual(new Set([0, 1]));
    // exactly one boundary along the row, and it sits in the middle of the ramp
    let changes = 0;
    for (let x = 1; x < 64; x++) if (labels[x] !== labels[x - 1]) changes++;
    expect(changes).toBe(1);
  });

  it("marks transparent pixels as void", () => {
    const img = raster(10, 10, (x) => (x < 5 ? [10, 10, 10, 0] : [200, 0, 0, 255]));
    const labels = assignLabels(img, paletteFromRgb([[200, 0, 0]]), null);
    expect(labels[0]).toBe(VOID);
    expect(labels[9]).toBe(0);
  });
});

describe("regions", () => {
  const W = 40;
  const H = 30;

  it("labels 4-connected components (diagonal neighbours are separate)", () => {
    const labels = new Uint8Array(4 * 4).fill(1);
    // checkerboard of 0/1
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) labels[y * 4 + x] = (x + y) & 1;
    const cc = labelComponents(labels, 4, 4);
    expect(cc.count).toBe(16);
    const flat = new Uint8Array(16).fill(2);
    expect(labelComponents(flat, 4, 4).count).toBe(1);
    flat[5] = VOID;
    const withHole = labelComponents(flat, 4, 4);
    expect(withHole.count).toBe(1);
    expect(withHole.comp[5]).toBe(-1);
  });

  it("removes isolated pixels", () => {
    const labels = new Uint8Array(W * H).fill(0);
    labels[10 * W + 10] = 1;
    expect(removePixelSpecks(labels, W, H)).toBe(1);
    expect(labels[10 * W + 10]).toBe(0);
  });

  it("merges tiny regions into their neighbours but keeps real shapes", () => {
    const pal = paletteFromRgb([
      [250, 250, 250],
      [20, 20, 20],
      [240, 240, 235],
    ]);
    const labels = new Uint8Array(W * H).fill(0);
    for (let y = 8; y < 22; y++) for (let x = 8; x < 22; x++) labels[y * W + x] = 1; // 14×14 shape
    for (let y = 2; y < 4; y++) for (let x = 30; x < 32; x++) labels[y * W + x] = 1; // 2×2 speck
    const r = cleanRegions(labels, W, H, pal, { minArea: 10, speckArea: 10, fine: 0, maxFaces: 1000 });
    expect(r.removed).toBe(1);
    expect(labels[3 * W + 30]).toBe(0);
    expect(labels[15 * W + 15]).toBe(1);
  });

  it("protects small, high-contrast details when fine-detail is high", () => {
    const pal = paletteFromRgb([
      [250, 250, 250],
      [10, 10, 10],
    ]);
    const make = () => {
      const l = new Uint8Array(W * H).fill(0);
      for (let y = 5; y < 8; y++) for (let x = 5; x < 8; x++) l[y * W + x] = 1; // 3×3 black dot on white
      return l;
    };
    const unprotected = make();
    cleanRegions(unprotected, W, H, pal, { minArea: 12, speckArea: 12, fine: 0, maxFaces: 1000 });
    expect(unprotected[6 * W + 6]).toBe(0);
    const protectedLabels = make();
    cleanRegions(protectedLabels, W, H, pal, { minArea: 12, speckArea: 12, fine: 1, maxFaces: 1000 });
    expect(protectedLabels[6 * W + 6]).toBe(1);
  });

  it("enforces the face budget", () => {
    const pal = paletteFromRgb([
      [0, 0, 0],
      [200, 200, 200],
      [100, 100, 100],
    ]);
    const r = rand(2);
    const labels = new Uint8Array(W * H);
    for (let i = 0; i < labels.length; i++) labels[i] = Math.floor(r() * 3);
    const res = cleanRegions(labels, W, H, pal, { minArea: 0, speckArea: 0, fine: 1, maxFaces: 50 }, 6);
    expect(res.budgetHit).toBe(true);
    expect(labelComponents(labels, W, H).count).toBeLessThanOrEqual(60);
  });

  it("majority filter smooths ragged boundaries", () => {
    const labels = new Uint8Array(W * H).fill(0);
    for (let y = 0; y < H; y++) for (let x = 20; x < W; x++) labels[y * W + x] = 1;
    labels[10 * W + 19] = 1; // bump
    labels[11 * W + 20] = 0; // dent
    majorityFilter(labels, W, H, 1);
    expect(labels[10 * W + 19]).toBe(0);
    expect(labels[11 * W + 20]).toBe(1);
  });

  it("removes only the border-connected background", () => {
    const pal = paletteFromRgb([
      [255, 255, 255],
      [0, 0, 0],
    ]);
    const labels = new Uint8Array(W * H).fill(0);
    // a black ring with white inside
    for (let y = 5; y < 25; y++) for (let x = 10; x < 30; x++) labels[y * W + x] = 1;
    for (let y = 9; y < 21; y++) for (let x = 14; x < 26; x++) labels[y * W + x] = 0;
    expect(removeBackground(labels, W, H, pal)).toBe(true);
    expect(labels[0]).toBe(VOID);
    expect(labels[15 * W + 20]).toBe(0); // enclosed white stays
    expect(labels[6 * W + 11]).toBe(1);
  });

  it("refuses to guess a background when the border is busy", () => {
    const pal = paletteFromRgb([
      [255, 255, 255],
      [0, 0, 0],
      [255, 0, 0],
    ]);
    const r = rand(4);
    const labels = new Uint8Array(W * H);
    for (let i = 0; i < labels.length; i++) labels[i] = Math.floor(r() * 3);
    const before = labels.slice();
    expect(removeBackground(labels, W, H, pal)).toBe(false);
    expect(Array.from(labels)).toEqual(Array.from(before));
  });
});

void hexToRgb;
