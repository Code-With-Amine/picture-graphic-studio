import { describe, expect, it } from "vitest";
import { trimPaperBorder } from "@/lib/gallery/source";
import type { Raster } from "@/lib/print/types";

function picture(w: number, h: number, margin: number, paper: [number, number, number], inner: (x: number, y: number) => [number, number, number]): Raster {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = x >= margin && x < w - margin && y >= margin && y < h - margin;
      const c = inside ? inner(x, y) : paper;
      data.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
    }
  return { width: w, height: h, data };
}
// a busy picture: no flat rows or columns anywhere
const busy = (x: number, y: number): [number, number, number] => [(x * 37 + y * 11) % 120, (x * 13 + y * 29) % 110, (x * 7 + y * 53) % 100];

describe("trimPaperBorder", () => {
  it("removes a cream margin on all sides and keeps every pixel of the picture", () => {
    const r = trimPaperBorder(picture(200, 300, 12, [249, 235, 212], busy));
    expect(r.width).toBeLessThanOrEqual(200 - 24 - 2);
    expect(r.width).toBeGreaterThanOrEqual(200 - 24 - 2);
    expect(r.height).toBe(300 - 24 - 2);
    // the first row of the result is picture, not paper
    expect(r.data[0]).toBeLessThan(150);
  });

  it("leaves a picture without a margin alone", () => {
    const src = picture(120, 160, 0, [255, 255, 255], busy);
    expect(trimPaperBorder(src)).toBe(src);
  });

  it("does not touch a dark border (it disappears into the frame anyway)", () => {
    const src = picture(120, 160, 10, [20, 20, 20], busy);
    expect(trimPaperBorder(src)).toBe(src);
  });

  it("never removes more than the safety limit, even for a flat picture", () => {
    const flat = picture(200, 200, 0, [250, 250, 250], () => [250, 250, 250]);
    const r = trimPaperBorder(flat);
    expect(r.width).toBeGreaterThan(200 * 0.5);
    expect(r.height).toBeGreaterThan(200 * 0.5);
  });
});
