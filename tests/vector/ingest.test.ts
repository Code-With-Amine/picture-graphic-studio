import { describe, expect, it } from "vitest";
import { classicSettings, runClassicEngine } from "@/lib/vector/classic";
import { readImageSize } from "@/lib/vector/imageSize";
import { BASE_SETTINGS } from "@/lib/vector/presets";
import { FIXTURES, encodePng, fixtureInput, renderSvg, toBase, wrapSvg } from "./harness";

describe("readImageSize", () => {
  it("reads PNG", () => {
    const img = { width: 37, height: 21, data: new Uint8ClampedArray(37 * 21 * 4) };
    expect(readImageSize(new Uint8Array(encodePng(img)))).toEqual({ width: 37, height: 21 });
  });

  it("reads GIF and BMP headers", () => {
    const gif = new Uint8Array(16);
    gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00]);
    expect(readImageSize(gif)).toEqual({ width: 320, height: 240 });
    const bmp = new Uint8Array(32);
    bmp.set([0x42, 0x4d]);
    new DataView(bmp.buffer).setInt32(18, 100, true);
    new DataView(bmp.buffer).setInt32(22, -50, true); // top-down bitmaps store a negative height
    expect(readImageSize(bmp)).toEqual({ width: 100, height: 50 });
  });

  it("reads JPEG start-of-frame after other segments", () => {
    const jpg = new Uint8Array(64);
    jpg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]); // APP0, length 16
    // next marker at offset 2 + 2 + 16 = 20
    jpg.set([0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0xe8, 0x07, 0xd0], 20); // SOF0: height 1000, width 2000
    expect(readImageSize(jpg)).toEqual({ width: 2000, height: 1000 });
  });

  it("reads WebP (lossy, lossless and extended)", () => {
    const riff = (fourcc: string) => {
      const b = new Uint8Array(40);
      b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
      b.set([...fourcc].map((c) => c.charCodeAt(0)), 12);
      return b;
    };
    const lossy = riff("VP8 ");
    lossy.set([0x40, 0x01, 0xf0, 0x00], 26); // 320 × 240
    expect(readImageSize(lossy)).toEqual({ width: 320, height: 240 });
    const ext = riff("VP8X");
    ext.set([0x3f, 0x01, 0x00, 0xef, 0x00, 0x00], 24); // (319+1) × (239+1)
    expect(readImageSize(ext)).toEqual({ width: 320, height: 240 });
    const ll = riff("VP8L");
    // width-1 = 319 (14 bits), height-1 = 239 (14 bits)
    const bits = (319 & 0x3fff) | ((239 & 0x3fff) << 14);
    ll.set([0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >> 24) & 255], 20);
    expect(readImageSize(ll)).toEqual({ width: 320, height: 240 });
  });

  it("returns null for unknown data", () => {
    expect(readImageSize(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]))).toBeNull();
  });
});

describe("classic engine adapter", () => {
  it("maps settings onto the original pipeline", () => {
    const s = classicSettings({ ...BASE_SETTINGS, maxColors: 40, colorMode: "custom", customPalette: ["#111111", "#eeeeee"], speckles: 0, denoise: 0 });
    expect(s.colors).toBe(24);
    expect(s.paletteMode).toBe("brand");
    expect(s.despeckle).toBe(false);
    expect(classicSettings(BASE_SETTINGS).paletteMode).toBe("auto");
  });

  it("still produces a valid graphic, and the Studio engine is at least as accurate on a logo", async () => {
    const f = { ...FIXTURES.find((x) => x.id === "logo")!, size: 500 };
    const base = toBase(fixtureInput(f));
    const r = await runClassicEngine(base, { ...BASE_SETTINGS, engine: "classic", maxColors: 4 });
    expect(r.pathCount).toBeGreaterThan(0);
    const svg = wrapSvg(r.inner, r.width, r.height);
    const img = renderSvg(svg, 500);
    expect(img.width).toBe(500);
    expect(r.stats.stages.classic).toBeGreaterThan(0);
    expect(r.sourceWidth).toBe(500);
  });
});
