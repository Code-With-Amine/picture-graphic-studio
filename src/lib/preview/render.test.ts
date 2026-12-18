import { describe, expect, it } from "vitest";
import { growTriangle } from "./render";

type P = { x: number; y: number };
const tri = (a: [number, number], b: [number, number], c: [number, number]): [P, P, P] => [
  { x: a[0], y: a[1] },
  { x: b[0], y: b[1] },
  { x: c[0], y: c[1] },
];
const area = (t: readonly P[]) => Math.abs((t[1].x - t[0].x) * (t[2].y - t[0].y) - (t[1].y - t[0].y) * (t[2].x - t[0].x)) / 2;
/** Distance from `p` to the infinite line through `a` and `b`. */
const lineDistance = (p: P, a: P, b: P) => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y);

describe("growTriangle (keeps mesh seams closed)", () => {
  it("pushes every edge outward by the requested distance", () => {
    const t = tri([0, 0], [10, 0], [0, 10]);
    const g = growTriangle(t, 1);
    for (let i = 0; i < 3; i++) {
      // each grown corner sits exactly `d` away from both original edges that meet there
      expect(lineDistance(g[i], t[i], t[(i + 1) % 3])).toBeCloseTo(1, 6);
      expect(lineDistance(g[i], t[(i + 2) % 3], t[i])).toBeCloseTo(1, 6);
    }
    expect(area(g)).toBeGreaterThan(area(t));
  });

  it("works for either winding order", () => {
    const ccw = tri([0, 0], [10, 0], [0, 10]);
    const cw = tri([0, 0], [0, 10], [10, 0]);
    expect(area(growTriangle(ccw, 0.8))).toBeCloseTo(area(growTriangle(cw, 0.8)), 6);
    // and both really grow (rather than shrink for one of them)
    expect(area(growTriangle(cw, 0.8))).toBeGreaterThan(area(cw));
  });

  it("leaves the original centre inside", () => {
    const g = growTriangle(tri([3, 4], [13, 6], [5, 15]), 0.8);
    const cx = (3 + 13 + 5) / 3;
    const cy = (4 + 6 + 15) / 3;
    // barycentric test against the grown triangle
    const d = (g[1].y - g[2].y) * (g[0].x - g[2].x) + (g[2].x - g[1].x) * (g[0].y - g[2].y);
    const l1 = ((g[1].y - g[2].y) * (cx - g[2].x) + (g[2].x - g[1].x) * (cy - g[2].y)) / d;
    const l2 = ((g[2].y - g[0].y) * (cx - g[2].x) + (g[0].x - g[2].x) * (cy - g[2].y)) / d;
    expect(l1).toBeGreaterThan(0);
    expect(l2).toBeGreaterThan(0);
    expect(l1 + l2).toBeLessThan(1);
  });

  it("caps the corner of a sliver so it cannot spike across the picture", () => {
    const sliver = tri([0, 0], [100, 0], [100, 0.4]);
    for (const p of growTriangle(sliver, 1)) {
      expect(Math.hypot(p.x - 0, p.y - 0)).toBeLessThan(110);
    }
    const g = growTriangle(sliver, 1);
    g.forEach((p, i) => {
      const original = sliver[i];
      expect(Math.hypot(p.x - original.x, p.y - original.y)).toBeLessThanOrEqual(3.0001);
    });
  });

  it("returns a flat triangle unchanged instead of producing NaN", () => {
    const flat = tri([0, 0], [5, 5], [10, 10]);
    expect(growTriangle(flat, 1)).toEqual(flat);
    expect(growTriangle(tri([0, 0], [10, 0], [0, 10]), 0)).toEqual(tri([0, 0], [10, 0], [0, 10]));
  });
});
