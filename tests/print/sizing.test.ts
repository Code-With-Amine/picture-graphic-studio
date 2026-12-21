import { describe, expect, it } from "vitest";
import { solveFinishedSize } from "@/lib/print/sizing";
import type { StickerOutlines } from "@/lib/print/sticker";

const fake = (w: number, h: number) => ({ bounds: { minX: 0, minY: 0, maxX: w, maxY: h } }) as unknown as StickerOutlines;

describe("solving for the finished sticker size", () => {
  it("reaches the target in one correction when the border is a fixed addition", async () => {
    let calls = 0;
    const r = await solveFinishedSize({ targetMm: 80, axis: "w", startWidthMm: 70, aspect: 1.2, build: async (w, h) => (calls++, fake(w + 5, h + 5)) });
    expect(Math.abs(r.errorMm)).toBeLessThanOrEqual(0.25);
    expect(r.widthMm).toBeCloseTo(75, 1);
    expect(r.heightMm).toBeCloseTo(75 * 1.2, 1);
    expect(calls).toBeLessThanOrEqual(2);
  });

  it("can drive the height instead of the width", async () => {
    const r = await solveFinishedSize({ targetMm: 100, axis: "h", startWidthMm: 40, aspect: 1.5, build: async (w, h) => fake(w + 6, h + 6) });
    expect(Math.abs(r.errorMm)).toBeLessThanOrEqual(0.25);
    expect(r.outlines.bounds.maxY).toBeCloseTo(100, 0);
  });

  it("keeps the closest result when the outline jumps with size (stray fragments dropping out)", async () => {
    // below 70 mm of artwork a far fragment is dropped, so the finished width jumps from 95 down to 58
    const build = async (w: number, h: number) => fake(w < 70 ? 0.8 * w + 5 : w + 5, h);
    const r = await solveFinishedSize({ targetMm: 60, axis: "w", startWidthMm: 55, aspect: 1, build });
    const probes = [55, 60, 65, 69.9].map((w) => Math.abs(0.8 * w + 5 - 60));
    expect(Math.abs(r.errorMm)).toBeLessThanOrEqual(Math.min(...probes) + 1e-6);
    expect(r.passes).toBeLessThanOrEqual(5);
  });

  it("stops after its pass limit and says how close it got", async () => {
    let calls = 0;
    const r = await solveFinishedSize({ targetMm: 50, axis: "w", startWidthMm: 30, aspect: 1, maxPasses: 3, build: async () => (calls++, fake(10 + (calls % 2) * 100, 10)) });
    expect(calls).toBe(3);
    expect(r.passes).toBe(3);
    expect(Number.isFinite(r.errorMm)).toBe(true);
  });

  it("reuses a result that was already built for the starting width", async () => {
    let calls = 0;
    const first = fake(75, 90);
    const r = await solveFinishedSize({ targetMm: 75, axis: "w", startWidthMm: 70, aspect: 1.2, first, build: async () => (calls++, fake(0, 0)) });
    expect(calls).toBe(0);
    expect(r.outlines).toBe(first);
  });
});
