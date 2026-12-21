import { describe, expect, it } from "vitest";
import { applyHomography, invertHomography, solveHomography, type Quad } from "@/lib/preview/geometry";
import { buildMockupScene, fitScale, MOCKUP_LABELS, STICKER_MOCKUPS, type MockupKind, type MockupScene } from "@/lib/print/mockup/scenes";
import { makeProjector, orbitCamera, toWorld, v3, dot, sub, length, type Vec3 } from "@/lib/print/mockup/vec";
import { roundedRect } from "@/lib/print/mockup/shapes";
import { orderedFaces, clipToNear } from "@/lib/print/mockup/paint";

const ALL: MockupKind[] = ["laptop", "phone", "notebook", "wall"];

/** point-in-polygon in the x–z plane */
function insidePlan(poly: Vec3[], p: Vec3): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

const px = (scene: MockupScene, p: Vec3) => makeProjector(scene.camera).project(p);
const decalQuad = (scene: MockupScene): Quad => scene.decal.corners.map((c) => ({ x: px(scene, c).x, y: px(scene, c).y })) as Quad;

describe("camera maths", () => {
  it("puts the target in the middle of the picture and farther things higher up and smaller", () => {
    const cam = orbitCamera({ target: v3(0, 0, 0), distance: 1000, elevationDeg: 40, yawDeg: 0, fovDeg: 30, width: 1600, height: 1200 });
    const proj = makeProjector(cam);
    const c = proj.project(v3(0, 0, 0));
    expect(c.x).toBeCloseTo(800, 6);
    expect(c.y).toBeCloseTo(600, 6);
    expect(c.depth).toBeCloseTo(1000, 6);
    const far = proj.project(v3(0, 0, -300));
    const near = proj.project(v3(0, 0, 300));
    expect(far.y).toBeLessThan(c.y);
    expect(near.y).toBeGreaterThan(c.y);
    expect(far.depth).toBeGreaterThan(near.depth);
    // a 100 mm segment is shorter the farther it is
    const seg = (z: number) => Math.abs(proj.project(v3(50, 0, z)).x - proj.project(v3(-50, 0, z)).x);
    expect(seg(-300)).toBeLessThan(seg(300));
  });

  it("maps a plane exactly: 3D positions on a surface round-trip through the homography", () => {
    const cam = orbitCamera({ target: v3(0, 0, 0), distance: 800, elevationDeg: 50, yawDeg: -20, fovDeg: 30, width: 1600, height: 1200 });
    const proj = makeProjector(cam);
    const rect = (x: number, z: number) => v3(x, 0, z);
    const plane: Quad = [{ x: -100, y: -50 }, { x: 100, y: -50 }, { x: 100, y: 50 }, { x: -100, y: 50 }];
    const screen = plane.map((p) => ({ x: proj.project(rect(p.x, p.y)).x, y: proj.project(rect(p.x, p.y)).y })) as Quad;
    const h = solveHomography(plane, screen)!;
    const inv = invertHomography(h)!;
    for (const [x, z] of [[0, 0], [37, -21], [-80, 45], [99, 49]]) {
      const s = proj.project(rect(x, z));
      const back = applyHomography(inv, { x: s.x, y: s.y });
      expect(back.x).toBeCloseTo(x, 4);
      expect(back.y).toBeCloseTo(z, 4);
    }
  });

  it("cuts polygons at the camera so nothing behind it is projected", () => {
    const cam = orbitCamera({ target: v3(0, 0, 0), distance: 500, elevationDeg: 10, yawDeg: 0, fovDeg: 40, width: 800, height: 600 });
    const proj = makeProjector(cam);
    const floor = [v3(-2000, 0, -500), v3(2000, 0, -500), v3(2000, 0, 3000), v3(-2000, 0, 3000)];
    const clipped = clipToNear(floor, proj);
    expect(clipped.length).toBeGreaterThanOrEqual(4);
    for (const p of clipped) expect(proj.project(p).depth).toBeGreaterThanOrEqual(59.9);
  });
});

describe("every scene puts the product on its surface, in proportion", () => {
  for (const kind of ALL) {
    const input = kind === "wall" ? { widthMm: 500, heightMm: 700 } : { widthMm: 60, heightMm: 52 };

    it(`${MOCKUP_LABELS[kind]}: the corners lie on the object, face the camera and stay in the picture`, () => {
      const scene = buildMockupScene(kind, input);
      const [tl, tr, br, bl] = scene.decal.corners;
      // a flat, undistorted rectangle in 3D, with the shown size
      expect(length(sub(tr, tl))).toBeCloseTo(scene.decal.widthMm, 3);
      expect(length(sub(bl, tl))).toBeCloseTo(scene.decal.heightMm, 3);
      expect(length(sub(br, bl))).toBeCloseTo(scene.decal.widthMm, 3);
      expect(dot(sub(tr, tl), sub(bl, tl))).toBeCloseTo(0, 3);
      expect(scene.decal.widthMm / scene.decal.heightMm).toBeCloseTo(input.widthMm / input.heightMm, 6);
      // …on the host surface
      if (kind === "wall") {
        for (const c of scene.decal.corners) {
          expect(c.x).toBeGreaterThan(-3500);
          expect(c.x).toBeLessThan(3500);
          expect(c.y).toBeGreaterThan(0);
          expect(c.y).toBeLessThan(2700);
          expect(c.z).toBeGreaterThan(0);
          expect(c.z).toBeLessThan(60);
        }
      } else {
        for (const c of scene.decal.corners) expect(insidePlan(scene.hostSurface, c)).toBe(true);
        for (const c of scene.decal.corners) expect(c.y).toBeGreaterThan(scene.hostSurface[0].y);
        expect(Math.abs(c3(scene.decal.corners).y - scene.hostSurface[0].y)).toBeLessThan(0.5);
      }
      // the camera looks at the printed side, and the whole product is inside the picture with room around it
      const centre = c3(scene.decal.corners);
      const normal = v3(0, kind === "wall" ? 0 : 1, kind === "wall" ? 1 : 0);
      expect(dot(normal, sub(scene.camera.position, centre))).toBeGreaterThan(0);
      if (kind !== "wall") {
        for (const c of scene.hostSurface) {
          const p = px(scene, c);
          expect(p.x).toBeGreaterThan(scene.camera.width * 0.02);
          expect(p.x).toBeLessThan(scene.camera.width * 0.98);
          expect(p.y).toBeGreaterThan(scene.camera.height * 0.02);
          expect(p.y).toBeLessThan(scene.camera.height * 0.98);
        }
      }
      for (const p of decalQuad(scene)) {
        expect(p.x).toBeGreaterThan(scene.camera.width * 0.03);
        expect(p.x).toBeLessThan(scene.camera.width * 0.97);
        expect(p.y).toBeGreaterThan(scene.camera.height * 0.03);
        expect(p.y).toBeLessThan(scene.camera.height * 0.97);
      }
    });

    it(`${MOCKUP_LABELS[kind]}: perspective is real (nearer edges are longer) and the area is large enough to judge`, () => {
      const scene = buildMockupScene(kind, input);
      const q = decalQuad(scene);
      const len = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
      const area = Math.abs(q.reduce((s, p, i) => s + (p.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * p.y), 0)) / 2;
      expect(area / (scene.camera.width * scene.camera.height)).toBeGreaterThan(0.012);
      // not a flat-on rectangle: the opposite edges differ in length
      expect(Math.abs(len(q[0], q[1]) - len(q[3], q[2])) + Math.abs(len(q[0], q[3]) - len(q[1], q[2]))).toBeGreaterThan(0.5);
    });

    it(`${MOCKUP_LABELS[kind]}: the scene is the same every time`, () => {
      expect(buildMockupScene(kind, input)).toEqual(buildMockupScene(kind, input));
    });
  }

  it("keeps a sticker inside the object for any size, shrinking (and saying so) only when it must", () => {
    for (const kind of STICKER_MOCKUPS) {
      for (const [w, h] of [[20, 20], [60, 52], [95, 40], [150, 150], [300, 120], [30, 400]]) {
        const scene = buildMockupScene(kind, { widthMm: w, heightMm: h });
        for (const c of scene.decal.corners) expect(insidePlan(scene.hostSurface, c), `${kind} ${w}×${h}`).toBe(true);
        expect(scene.decal.widthMm / scene.decal.heightMm).toBeCloseTo(w / h, 6);
        expect(scene.decal.scale).toBeLessThanOrEqual(1);
        expect(scene.decal.widthMm).toBeCloseTo(w * scene.decal.scale, 6);
        if (scene.decal.scale < 0.999) expect(scene.decal.note).toMatch(new RegExp(`${Math.round(scene.decal.scale * 100)}%`));
        else expect(scene.decal.note).toBeUndefined();
      }
    }
  });

  it("shows real sizes: a 60 mm sticker is 60/310 of a laptop lid, and 60/71 of a phone is too much so it is reduced", () => {
    const lap = buildMockupScene("laptop", { widthMm: 60, heightMm: 60 });
    expect(lap.decal.scale).toBe(1);
    expect(lap.decal.widthMm / lap.hostSizeMm.width).toBeCloseTo(60 / 310, 6);
    const phone = buildMockupScene("phone", { widthMm: 60, heightMm: 60 });
    expect(phone.hostSizeMm).toEqual({ width: 71, height: 147 });
    expect(phone.decal.scale).toBeLessThanOrEqual(fitScale(60, 60, 71 * 0.82, 147 * 0.46) + 1e-9);
    expect(phone.decal.scale).toBeLessThan(1);
    const small = buildMockupScene("phone", { widthMm: 40, heightMm: 40 });
    expect(small.decal.scale).toBe(1);
    // on screen, the same sticker is bigger on the phone than on the laptop because the camera is closer, but relative to the object it is true
    expect(small.decal.widthMm / small.hostSizeMm.width).toBeCloseTo(40 / 71, 6);
  });

  it("keeps the phone's sticker clear of the camera bump", () => {
    const scene = buildMockupScene("phone", { widthMm: 50, heightMm: 50 });
    const bump = scene.faces.filter((f) => f.group === 2).flatMap((f) => f.pts);
    expect(bump.length).toBeGreaterThan(8); // the plateau really is part of the scene
    const bumpBottom = Math.max(...bump.map((p) => p.z));
    // in the phone's own frame the bump is the top-left; compare in plan view using the phone's local coordinates
    const place = { x: 0, y: 0, z: 0, yawDeg: -23 };
    const local = (p: Vec3) => {
      const a = (place.yawDeg * Math.PI) / 180;
      return { x: p.x * Math.cos(a) - p.z * Math.sin(a), z: p.x * Math.sin(a) + p.z * Math.cos(a) };
    };
    const decalTop = Math.min(...scene.decal.corners.map((c) => local(c).z));
    const bumpEdge = Math.max(...bump.map((p) => local(p).z));
    expect(decalTop).toBeGreaterThan(bumpEdge);
    expect(bumpBottom).toBeDefined();
  });
});

describe("wall scene: real dimensions, the same room", () => {
  const faces = (s: MockupScene, groups: number[]) => s.faces.filter((f) => groups.includes(f.group));

  it("scales with the poster: an A1 is twice an A3 on the wall, and hangs the same height above the console", () => {
    const a3 = buildMockupScene("wall", { widthMm: 297, heightMm: 420 });
    const a1 = buildMockupScene("wall", { widthMm: 594, heightMm: 841 });
    expect(a1.decal.widthMm / a3.decal.widthMm).toBeCloseTo(2, 2);
    expect(a1.decal.heightMm / a3.decal.heightMm).toBeCloseTo(841 / 420, 2);
    for (const s of [a3, a1]) {
      const bottom = Math.min(...s.decal.corners.map((c) => c.y));
      expect(bottom).toBeCloseTo(740 + 230, 3); // console top + gap
    }
    // the furniture does not change with the poster (only the camera moves), so size can be judged against it
    expect(faces(a3, [10, 11, 12, 13, 20, 30, 31, 32])).toEqual(faces(a1, [10, 11, 12, 13, 20, 30, 31, 32]));
    expect(a1.camera.position).not.toEqual(a3.camera.position);
  });

  it("shows a bare poster by default; hardware or a frame only when asked for", () => {
    const base = { widthMm: 500, heightMm: 700 };
    const groups = (hang?: "rails" | "black" | "white" | "oak" | "none") => [...new Set(buildMockupScene("wall", { ...base, hang }).faces.map((f) => f.group))].filter((g) => g >= 80).sort();
    expect(groups("none")).toEqual([]);
    expect(groups(undefined)).toEqual([]); // nothing is added unless it is asked for
    expect(groups("rails")).toEqual([80, 81]);
    expect(groups("black")).toEqual([82, 83, 84, 85]);
    const black = buildMockupScene("wall", { ...base, hang: "black" }).faces.filter((f) => f.group === 82 && f.normal.y > 0.9);
    expect(black[0].color).toEqual([28, 28, 30]);
    const white = buildMockupScene("wall", { ...base, hang: "white" }).faces.find((f) => f.group === 82)!;
    expect(white.color).toEqual([244, 242, 238]);
    // the four bars of a box frame meet the poster's edges exactly: no gap, no overlap onto the picture
    const sc = buildMockupScene("wall", { ...base, hang: "oak" });
    const box = (g: number) => {
      const pts = sc.faces.filter((f) => f.group === g).flatMap((f) => f.pts);
      return { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
    };
    const [tl, tr, , bl] = sc.decal.corners;
    expect(box(84).x1).toBeCloseTo(bl.x, 6);
    expect(box(85).x0).toBeCloseTo(tr.x, 6);
    expect(box(82).y0).toBeCloseTo(tl.y, 6);
    expect(box(83).y1).toBeCloseTo(bl.y, 6);
  });

  it("is lit from the right, so the shadow falls to the left", () => {
    const scene = buildMockupScene("wall", { widthMm: 500, heightMm: 700 });
    expect(scene.light.x).toBeGreaterThan(0);
  });
});

describe("draw order", () => {
  it("draws what rests on something after it, so a small object is never painted over by a large one", () => {
    const scene = buildMockupScene("phone", { widthMm: 50, heightMm: 50 });
    const layerOf = (group: number) => Math.max(...scene.faces.filter((f) => f.group === group).map((f) => f.layer));
    expect(layerOf(2)).toBeGreaterThan(layerOf(1)); // the camera plateau over the phone body
    expect(layerOf(3)).toBeGreaterThan(layerOf(2)); // the lenses over the plateau
    expect(layerOf(4)).toBeGreaterThan(layerOf(3)); // the glass inside each lens ring
    // an object is one group with one layer, so the painter orders whole objects
    for (const kind of ALL) {
      const sc = buildMockupScene(kind, kind === "wall" ? { widthMm: 400, heightMm: 600 } : { widthMm: 50, heightMm: 50 });
      const byGroup = new Map<number, Set<number>>();
      for (const f of sc.faces) (byGroup.get(f.group) ?? byGroup.set(f.group, new Set()).get(f.group)!).add(f.layer);
      for (const [g, layers] of byGroup) expect(layers.size, `${kind} group ${g}`).toBe(1);
    }
    const wall = buildMockupScene("wall", { widthMm: 500, heightMm: 700 });
    const top = Math.max(...wall.faces.filter((f) => f.group === 10).map((f) => f.layer));
    expect(top).toBeGreaterThan(Math.max(...wall.faces.filter((f) => [11, 12, 13].includes(f.group)).map((f) => f.layer)));
  });

  it("never draws a face that points away from the camera, and draws far objects first", () => {
    for (const kind of ALL) {
      const scene = buildMockupScene(kind, kind === "wall" ? { widthMm: 400, heightMm: 600 } : { widthMm: 50, heightMm: 50 });
      const proj = makeProjector(scene.camera);
      const order = orderedFaces(scene, proj);
      expect(order.length).toBeGreaterThan(3);
      for (const f of order) {
        const c = v3(f.pts.reduce((s, p) => s + p.x, 0) / f.pts.length, f.pts.reduce((s, p) => s + p.y, 0) / f.pts.length, f.pts.reduce((s, p) => s + p.z, 0) / f.pts.length);
        expect(dot(f.normal, sub(scene.camera.position, c))).toBeGreaterThan(0);
      }
      // layers never go backwards
      for (let i = 1; i < order.length; i++) expect(order[i].layer).toBeGreaterThanOrEqual(order[i - 1].layer);
    }
  });

  it("builds rounded outlines whose corners are round", () => {
    const outline = roundedRect(100, 60, 10, 8);
    expect(outline.length).toBe(36);
    const xs = outline.map((p) => p[0]);
    const zs = outline.map((p) => p[1]);
    expect(Math.max(...xs)).toBeCloseTo(50, 6);
    expect(Math.min(...zs)).toBeCloseTo(-30, 6);
    // the very corner of the bounding box is not part of a rounded rectangle
    expect(outline.some((p) => Math.abs(p[0] - 50) < 1e-6 && Math.abs(p[1] + 30) < 1e-6)).toBe(false);
    expect(toWorld({ x: 10, y: 5, z: 0, yawDeg: 0 }, 1, 2, 3)).toEqual({ x: 11, y: 7, z: 3 });
  });
});

function c3(pts: Vec3[]): Vec3 {
  return v3(pts.reduce((s, p) => s + p.x, 0) / pts.length, pts.reduce((s, p) => s + p.y, 0) / pts.length, pts.reduce((s, p) => s + p.z, 0) / pts.length);
}
