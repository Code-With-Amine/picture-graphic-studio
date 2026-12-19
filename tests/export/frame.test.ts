import { describe, expect, it } from "vitest";
import { DEFAULT_FRAME, RATIOS, buildFramedSvg, computeFrame, type FrameOptions } from "@/lib/svg/frame";

const opts = (o: Partial<FrameOptions>): FrameOptions => ({ ...DEFAULT_FRAME, ...o });

describe("canvas ratios", () => {
  it("the A-series canvas has the paper's √2 ratio, so A4 and A3 prints are the right size", () => {
    const a = RATIOS.find((r) => r.id === "a")!.size!;
    expect(a[1] / a[0]).toBeCloseTo(Math.SQRT2, 6);
    // ISO rounds A4 to 210 × 297 mm; the exact √2 sheet is 296.985 mm tall — well inside printing tolerance
    expect((210 * a[1]) / a[0]).toBeCloseTo(297, 1);
    expect((420 * a[1]) / a[0]).toBeCloseTo(594, 0);
  });

  it("the poster ratios are exact", () => {
    const size = (id: string) => RATIOS.find((r) => r.id === id)!.size!;
    expect(size("2:3")[1] / size("2:3")[0]).toBe(1.5);
    expect(size("4:5")[1] / size("4:5")[0]).toBe(1.25);
    expect(size("1:1")[1] / size("1:1")[0]).toBe(1);
  });
});

describe("computeFrame", () => {
  it("'original' keeps the picture's shape at 1080 on its long side", () => {
    const g = computeFrame(2000, 1000, opts({ ratio: "original" }));
    expect([g.W, g.H]).toEqual([1080, 540]);
    expect(g.s).toBeCloseTo(0.54, 6);
    expect([g.tx, g.ty]).toEqual([0, 0]);
  });

  it("fit keeps the whole picture, centred, with the margin on the short side", () => {
    const g = computeFrame(100, 50, opts({ ratio: "1:1", fit: "fit", padding: 10 }));
    // 10 % of 1080 = 108 px of margin each side → 864 px available
    expect(g.s).toBeCloseTo(8.64, 6);
    expect(g.tx).toBeCloseTo(108, 6);
    expect(g.ty).toBeCloseTo((1080 - 50 * 8.64) / 2, 6);
  });

  it("fill covers the canvas and trims the overflow", () => {
    const g = computeFrame(100, 50, opts({ ratio: "1:1", fit: "crop" }));
    expect(g.s).toBeCloseTo(21.6, 6);
    expect(g.tx).toBeCloseTo((1080 - 100 * 21.6) / 2, 6);
    expect(g.ty).toBeCloseTo(0, 6);
  });

  it("the margin is capped so the picture never disappears", () => {
    const g = computeFrame(100, 100, opts({ ratio: "1:1", fit: "fit", padding: 999 }));
    expect(g.s).toBeGreaterThan(0);
    expect(g.s).toBeCloseTo((1080 * 0.4) / 100, 6);
  });
});

describe("buildFramedSvg", () => {
  const g = computeFrame(100, 100, opts({ ratio: "1:1" }));

  it("has no backdrop rectangle when the canvas is transparent", () => {
    const svg = buildFramedSvg("<path/>", g, opts({ background: null }));
    expect(svg).not.toMatch(/<rect width="1080" height="1080" fill=/);
    expect(svg).toMatch(/viewBox="0 0 1080 1080"/);
    expect(svg).toMatch(/width="1080" height="1080"/);
  });

  it("paints the chosen backdrop behind the artwork", () => {
    const svg = buildFramedSvg("<path/>", g, opts({ background: "#F5F1E8" }));
    expect(svg.indexOf('fill="#F5F1E8"')).toBeGreaterThan(-1);
    expect(svg.indexOf('fill="#F5F1E8"')).toBeLessThan(svg.indexOf("<path/>"));
  });

  it("records the real-world size in millimetres without changing the drawing", () => {
    const svg = buildFramedSvg("<path/>", g, opts({}), { widthMm: 210, heightMm: 210 });
    expect(svg).toMatch(/width="210mm" height="210mm" viewBox="0 0 1080 1080"/);
  });
});
