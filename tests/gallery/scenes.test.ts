import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUILT_IN_SCENES, DEFAULT_SCENE, applyHomography, cropCorners, cornersProblem, homography, pickScenes, quadAspect, type Corners } from "@/lib/gallery/scenes";

const quad: Corners = [{ x: 0.312, y: 0.14 }, { x: 0.688, y: 0.15 }, { x: 0.68, y: 0.61 }, { x: 0.305, y: 0.602 }];

describe("built-in scenes", () => {
  it("has four scenes whose photographs exist and whose poster spots are usable", () => {
    expect(BUILT_IN_SCENES.map((s) => s.id)).toEqual(["bedroom", "sideboard", "desk", "shelf"]);
    expect(DEFAULT_SCENE.id).toBe("bedroom");
    for (const s of BUILT_IN_SCENES) {
      expect(existsSync(join(process.cwd(), "public", s.src)), s.id).toBe(true);
      expect(cornersProblem(s.corners), s.id).toBeNull();
      expect(s.shadow).toBe("right");
      for (const p of s.corners) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(1);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(1);
      }
    }
  });

  it("shows each scene zoomed in so a poster can be at least 1000 px wide, with room around it", () => {
    for (const s of BUILT_IN_SCENES) {
      expect(s.crop.x, s.id).toBeGreaterThanOrEqual(0);
      expect(s.crop.y, s.id).toBeGreaterThanOrEqual(0);
      expect(s.crop.x + s.crop.s, s.id).toBeLessThanOrEqual(1);
      expect(s.crop.y + s.crop.s * (895 / 1120), s.id).toBeLessThanOrEqual(1.0001);
      const c = cropCorners(s);
      const width = (c[1].x - c[0].x) * 1600;
      expect(width, s.id).toBeGreaterThanOrEqual(1000);
      for (const p of c) {
        expect(p.x, s.id).toBeGreaterThan(0.04);
        expect(p.x, s.id).toBeLessThan(0.96);
        expect(p.y, s.id).toBeGreaterThan(0.04);
        expect(p.y, s.id).toBeLessThan(0.96);
      }
    }
  });

  it("gives an artwork the same two different rooms every time", () => {
    for (const seed of [0, 1, 7, 12345, 4294967295, -9]) {
      const a = pickScenes(seed), b = pickScenes(seed);
      expect(a).toEqual(b);
      expect(a.wall.id).not.toBe(a.lifestyle.id);
    }
  });

  it("starts different artworks at different scenes and uses all four", () => {
    const walls = new Set([0, 1, 2, 3].map((s) => pickScenes(s).wall.id));
    expect(walls.size).toBe(4);
    const all = new Set([0, 1, 2, 3].flatMap((s) => [pickScenes(s).wall.id, pickScenes(s).lifestyle.id]));
    expect(all.size).toBe(4);
  });

  it("falls back to the default scene for a seed that is not a number", () => {
    expect(pickScenes(NaN).wall).toBe(DEFAULT_SCENE);
  });
});

describe("marked corners", () => {
  it("accepts a spot marked in order and refuses folded or tiny ones", () => {
    expect(cornersProblem(quad)).toBeNull();
    expect(cornersProblem([quad[0], quad[2], quad[1], quad[3]])).not.toBeNull();
    const tiny: Corners = [{ x: 0.5, y: 0.5 }, { x: 0.52, y: 0.5 }, { x: 0.52, y: 0.52 }, { x: 0.5, y: 0.52 }];
    expect(cornersProblem(tiny)).not.toBeNull();
  });
  it("estimates the shape of the marked spot", () => {
    const r: Corners = [{ x: 0.2, y: 0.1 }, { x: 0.6, y: 0.1 }, { x: 0.6, y: 0.7 }, { x: 0.2, y: 0.7 }];
    expect(quadAspect(r)).toBeCloseTo(0.4 / 0.6, 6);
  });
});

describe("perspective", () => {
  it("maps the corners of the rectangle onto the corners of the quad", () => {
    const m = homography(400, 600, quad);
    const at = (x: number, y: number) => applyHomography(m, x, y);
    expect(at(0, 0).x).toBeCloseTo(quad[0].x, 9);
    expect(at(400, 0).y).toBeCloseTo(quad[1].y, 9);
    expect(at(400, 600).x).toBeCloseTo(quad[2].x, 9);
    expect(at(0, 600).y).toBeCloseTo(quad[3].y, 9);
  });
  it("is the identity-like scaling for a plain rectangle", () => {
    const r: Corners = [{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 170 }, { x: 10, y: 170 }];
    const m = homography(50, 75, r);
    const c = applyHomography(m, 25, 37.5);
    expect(c.x).toBeCloseTo(60, 6);
    expect(c.y).toBeCloseTo(95, 6);
  });
});
