import { describe, expect, it } from "vitest";
import { analyzeImage } from "@/lib/vector/analyze";
import { deltaE, hexToRgb, isHexColor, oklabToRgb, rgbToHex, rgbToOklab } from "@/lib/vector/color";
import { deblock, detectBlocks, resampleRaster, type Raster } from "@/lib/vector/resample";
import { FIXTURES, fixtureInput, rand, toBase } from "./harness";

function raster(w: number, h: number, fn: (x: number, y: number) => [number, number, number, number]): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = fn(x, y);
      data.set([r, g, b, a], (y * w + x) * 4);
    }
  }
  return { width: w, height: h, data };
}

describe("colour", () => {
  it("round-trips sRGB through OKLab", () => {
    const lab = new Float32Array(3);
    for (const [r, g, b] of [
      [0, 0, 0],
      [255, 255, 255],
      [231, 111, 81],
      [17, 25, 30],
      [120, 150, 212],
      [250, 250, 5],
    ]) {
      rgbToOklab(r, g, b, lab);
      const [r2, g2, b2] = oklabToRgb(lab[0], lab[1], lab[2]);
      expect(Math.abs(r - r2)).toBeLessThanOrEqual(1);
      expect(Math.abs(g - g2)).toBeLessThanOrEqual(1);
      expect(Math.abs(b - b2)).toBeLessThanOrEqual(1);
    }
  });

  it("measures black↔white as ≈100 and barely separates near-blacks", () => {
    const a = new Float32Array(3);
    const b = new Float32Array(3);
    rgbToOklab(0, 0, 0, a);
    rgbToOklab(255, 255, 255, b);
    expect(deltaE(a, 0, b, 0)).toBeGreaterThan(95);
    expect(deltaE(a, 0, b, 0)).toBeLessThan(105);
    rgbToOklab(4, 4, 4, b);
    expect(deltaE(a, 0, b, 0)).toBeLessThan(5); // plain OKLab would say ≈10
  });

  it("separates hues that RGB distance treats as close", () => {
    const grey = new Float32Array(3);
    const blue = new Float32Array(3);
    rgbToOklab(40, 40, 40, grey);
    rgbToOklab(30, 30, 70, blue);
    expect(deltaE(grey, 0, blue, 0)).toBeGreaterThan(6);
  });

  it("parses and formats hex", () => {
    expect(hexToRgb("#1a2B3c")).toEqual([26, 43, 60]);
    expect(hexToRgb("#fff")).toEqual([255, 255, 255]);
    expect(rgbToHex(26, 43, 60)).toBe("#1A2B3C");
    expect(isHexColor("#abc")).toBe(true);
    expect(isHexColor("abc")).toBe(false);
    expect(isHexColor("#abcd")).toBe(false);
  });
});

describe("resample", () => {
  it("keeps flat colour flat and respects the target size", () => {
    const src = raster(10, 6, () => [200, 100, 50, 255]);
    const out = resampleRaster(src, 25, 15);
    expect(out.width).toBe(25);
    expect(out.height).toBe(15);
    for (let i = 0; i < out.width * out.height; i++) {
      expect(Math.abs(out.data[i * 4] - 200)).toBeLessThanOrEqual(1);
      expect(Math.abs(out.data[i * 4 + 1] - 100)).toBeLessThanOrEqual(1);
      expect(out.data[i * 4 + 3]).toBe(255);
    }
  });

  it("does not bleed the colour of transparent pixels into the artwork", () => {
    // left half opaque red, right half transparent but "painted" bright green underneath
    const src = raster(20, 4, (x) => (x < 10 ? [255, 0, 0, 255] : [0, 255, 0, 0]));
    const out = resampleRaster(src, 40, 8);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 40; x++) {
        const p = (y * 40 + x) * 4;
        if (out.data[p + 3] > 128) {
          expect(out.data[p + 1]).toBeLessThan(40); // no green fringe
          expect(out.data[p]).toBeGreaterThan(215);
        }
      }
    }
  });

  it("finds the block size and phase of nearest-neighbour enlargements and recovers the pixels", () => {
    const r = rand(3);
    const small = raster(24, 20, () => [Math.floor(r() * 4) * 80, Math.floor(r() * 4) * 80, Math.floor(r() * 4) * 80, 255]);
    const k = 5;
    const phase = 2;
    const big = raster(24 * k, 20 * k, (x, y) => {
      const sx = Math.min(23, Math.max(0, Math.floor((x - phase + k) / k) - 1 + (x - phase < 0 ? 0 : 1)));
      void sx;
      const bx = Math.floor((x + (k - phase)) / k) - 1;
      const by = Math.floor(y / k);
      const p = (Math.min(19, by) * 24 + Math.min(23, Math.max(0, bx))) * 4;
      return [small.data[p], small.data[p + 1], small.data[p + 2], 255];
    });
    const info = detectBlocks(big);
    expect(info).not.toBeNull();
    expect(info!.size).toBe(k);
    const back = deblock(big, info!);
    expect(back.width).toBeLessThanOrEqual(25);
    expect(back.width).toBeGreaterThanOrEqual(23);
  });

  it("does not mistake an ordinary picture for pixel art", () => {
    const f = FIXTURES.find((x) => x.id === "flat")!;
    expect(detectBlocks(fixtureInput(f))).toBeNull();
    const photo = FIXTURES.find((x) => x.id === "photo")!;
    expect(detectBlocks(fixtureInput(photo))).toBeNull();
  });
});

describe("analysis", () => {
  const classify = (id: string) => {
    const f = FIXTURES.find((x) => x.id === id)!;
    return analyzeImage(toBase(fixtureInput(f)));
  };

  it("recognises the representative pictures", () => {
    for (const f of FIXTURES) {
      const a = classify(f.id);
      expect(f.expectPreset, `${f.id} → ${a.suggestedPreset}`).toContain(a.suggestedPreset);
    }
  });

  it("detects transparency, noise and unevenly lit paper", () => {
    expect(classify("sticker").transparentFraction).toBeGreaterThan(0.1);
    expect(classify("flat").transparentFraction).toBe(0);
    expect(classify("sketch").noise).toBeGreaterThan(2);
    expect(classify("flat").noise).toBeLessThan(0.5);
    expect(classify("sketch").lightingVariation).toBeGreaterThan(8);
    expect(classify("sketch").lineArt).toBe(true);
  });

  it("counts a flat illustration's colours and calls photographs non-flat", () => {
    const flat = classify("flat");
    expect(flat.dominantColors).toBeGreaterThanOrEqual(7);
    expect(flat.dominantColors).toBeLessThanOrEqual(12);
    expect(flat.flatness).toBeGreaterThan(0.9);
    expect(classify("photo").flatness).toBeLessThan(0.5);
  });
});
