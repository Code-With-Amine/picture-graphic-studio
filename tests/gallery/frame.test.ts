import { describe, expect, it } from "vitest";
import { FRAME_METRICS, frameFit, frameLayout, frameSize } from "@/lib/gallery/frame";

const ASPECTS = [0.5, 0.667, 0.707, 0.75, 1, 1.4, 1.78];

describe("poster frame geometry", () => {
  it("fills the frame with the artwork: no mat, no margin, on any artwork shape", () => {
    for (const aspect of ASPECTS) {
      const outer = { x: 100, y: 50, ...frameSize(aspect, 1000) };
      const L = frameLayout(outer, aspect);
      expect(L.window.x).toBeCloseTo(L.inner.x, 6);
      expect(L.window.y).toBeCloseTo(L.inner.y, 6);
      expect(L.window.w).toBeCloseTo(L.inner.w, 6);
      expect(L.window.h).toBeCloseTo(L.inner.h, 6);
    }
  });

  it("shows the artwork at exactly its own proportions (never cropped or stretched)", () => {
    for (const aspect of ASPECTS) {
      const L = frameLayout({ x: 0, y: 0, ...frameSize(aspect, 1000) }, aspect);
      expect(L.window.w / L.window.h).toBeCloseTo(aspect, 6);
    }
  });

  it("gives every poster the same frame: the bar is the same fraction of the short side", () => {
    for (const aspect of ASPECTS) {
      const o = { x: 0, y: 0, ...frameSize(aspect, 1000) };
      expect(frameLayout(o, aspect).bar).toBeCloseTo(1000 * FRAME_METRICS.bar, 6);
      expect(Math.min(o.w, o.h)).toBeCloseTo(1000, 6);
    }
  });

  it("fits the largest frame inside a box", () => {
    for (const aspect of ASPECTS) {
      const f = frameFit(aspect, 780, 960);
      expect(f.w).toBeLessThanOrEqual(780 + 1e-6);
      expect(f.h).toBeLessThanOrEqual(960 + 1e-6);
      expect(Math.max(780 - f.w, 960 - f.h)).toBeLessThan(1e-6 + Math.max(780, 960)); // touches at least one side
      expect(Math.abs(780 - f.w) < 1e-6 || Math.abs(960 - f.h) < 1e-6).toBe(true);
    }
  });
});
