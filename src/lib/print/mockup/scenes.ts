/**
 * The mockup scenes, described as 3D geometry in real millimetres (pure data, no canvas):
 *   laptop · phone · notebook  — a sticker on a desk, seen from above at an angle
 *   wall                       — a poster hung in a living room
 *
 * Everything that matters for correctness lives here and is unit-tested: the sticker is placed ON the
 * object's surface, at its real size relative to that object (shrunk, with a note, only when it would not
 * fit), and its four corners are exact 3D points, so the picture shows it with true perspective and no
 * distortion. Painting (colours, light, shadow) is separate (paint.ts).
 */
import { boxFaces, circle, flatFace, roundedRect, slabFaces, type Face, type RGB, type SlabColors } from "./shapes";
import { makeProjector, norm, orbitCamera, toWorld, v3, type Camera, type Placement, type Vec3 } from "./vec";

export type MockupKind = "laptop" | "phone" | "notebook" | "wall";
export const STICKER_MOCKUPS: MockupKind[] = ["laptop", "phone", "notebook"];

export const MOCKUP_LABELS: Record<MockupKind, string> = {
  laptop: "Laptop",
  phone: "Smartphone",
  notebook: "Notebook",
  wall: "Wall",
};

export interface Surface {
  pts: Vec3[];
  color: RGB;
  texture: "planks" | "plaster" | "rug" | "none";
  plank?: { widthMm: number; along: "x" | "z" };
}

export interface SceneShadow {
  /** Polygons on the ground; they are painted together as ONE shape so overlaps do not double up. */
  polys: Vec3[][];
  blurMm: number;
  alpha: number;
}

export interface Stem {
  pts: Vec3[];
  color: string;
  widthPx: number;
}

export interface DecalPlacement {
  /** TL, TR, BR, BL of the artwork, in the artwork's own reading order. */
  corners: [Vec3, Vec3, Vec3, Vec3];
  /** The size the artwork has in the picture (mm). */
  widthMm: number;
  heightMm: number;
  /** 1 = real size; less when it would not fit the object. */
  scale: number;
  note?: string;
}

export interface MockupScene {
  kind: MockupKind;
  camera: Camera;
  /** Unit vector from the surface toward the light. */
  light: Vec3;
  /** Screen-space direction toward the light for the compositor's cast shadow (degrees). */
  lightAngleDeg: number;
  surfaces: Surface[];
  shadows: SceneShadow[];
  faces: Face[];
  stems: Stem[];
  /** A soft patch of window light on the wall (wall scene only). */
  windowLight?: Vec3[];
  decal: DecalPlacement;
  /** The polygon the decal has to lie within. */
  hostSurface: Vec3[];
  /** Real size of the object the decal is on (mm). */
  hostSizeMm: { width: number; height: number };
}

export interface SceneInput {
  /** Size of the artwork as it will print (mm). */
  widthMm: number;
  heightMm: number;
  width?: number;
  height?: number;
  /** Wall only: how the poster hangs. */
  hang?: "rails" | "black" | "white" | "oak" | "none";
  /**
   * Sticker scenes only. `zoom` multiplies the camera distance (below 1 comes closer); `onDecal` aims the camera at
   * the sticker instead of the middle of the object. The default framing shows the whole object.
   */
  framing?: { zoom?: number; onDecal?: boolean };
}

const decalCentre = (corners: [Vec3, Vec3, Vec3, Vec3]): Vec3 => v3(corners.reduce((a, c) => a + c.x, 0) / 4, corners.reduce((a, c) => a + c.y, 0) / 4, corners.reduce((a, c) => a + c.z, 0) / 4);
function aimed(input: SceneInput, target: Vec3, corners: [Vec3, Vec3, Vec3, Vec3], distance: number): { target: Vec3; distance: number } {
  const f = input.framing;
  return { target: f?.onDecal ? decalCentre(corners) : target, distance: distance * (f?.zoom ?? 1) };
}

const W = 1600;
const H = 1200;
export const DEFAULT_MOCKUP_SIZE = { width: W, height: H };

const LIGHT = norm(v3(-0.5, 0.78, 0.38));

/** The largest size ≤ the artwork's that fits inside (maxW × maxH), keeping its proportions. */
export function fitScale(widthMm: number, heightMm: number, maxW: number, maxH: number): number {
  return Math.min(1, maxW / widthMm, maxH / heightMm);
}

type Outline2 = Array<[number, number]>;

function insideOutline(outline: Outline2, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

function edgeDistance(outline: Outline2, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return best;
}

/**
 * How much of its real size the artwork can keep and still sit wholly on the object (inside its outline, at
 * least `inset` mm from the edge, clear of anything in `avoid`), without covering more than the given share.
 * 1 whenever it fits as it is.
 */
function fitOnSurface(o: { outline: Outline2; w: number; h: number; cu: number; cv: number; rotDeg: number; inset: number; maxW: number; maxH: number; avoid?: (x: number, z: number) => boolean }): number {
  const cap = fitScale(o.w, o.h, o.maxW, o.maxH);
  const a = (o.rotDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const fits = (s: number) => {
    const hw = (o.w * s) / 2;
    const hh = (o.h * s) / 2;
    for (let i = 0; i <= 8; i++) {
      for (const [dx, dz] of [[-hw + (2 * hw * i) / 8, -hh], [-hw + (2 * hw * i) / 8, hh], [-hw, -hh + (2 * hh * i) / 8], [hw, -hh + (2 * hh * i) / 8]]) {
        const x = o.cu + dx * c - dz * sn;
        const z = o.cv + dx * sn + dz * c;
        if (!insideOutline(o.outline, x, z) || edgeDistance(o.outline, x, z) < o.inset || o.avoid?.(x, z)) return false;
      }
    }
    return true;
  };
  if (fits(cap)) return cap;
  let lo = 0.04;
  let hi = cap;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

function flatDecal(place: Placement, surfaceY: number, cu: number, cv: number, w: number, h: number, rotDeg: number): [Vec3, Vec3, Vec3, Vec3] {
  const a = (rotDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const corner = (dx: number, dz: number) => toWorld(place, cu + dx * c - dz * s, surfaceY + 0.12, cv + dx * s + dz * c);
  return [corner(-w / 2, -h / 2), corner(w / 2, -h / 2), corner(w / 2, h / 2), corner(-w / 2, h / 2)];
}

/** The shadow a prism casts on the desk: its footprint plus a copy pushed away from the light, joined along every edge. */
function prismShadow(outline: Array<[number, number]>, height: number, place: Placement): Vec3[][] {
  const dx = (-LIGHT.x / LIGHT.y) * height;
  const dz = (-LIGHT.z / LIGHT.y) * height;
  const foot = outline.map(([x, z]) => toWorld(place, x, 0.05, z));
  const top = foot.map((p) => v3(p.x + dx, 0.05, p.z + dz));
  const polys: Vec3[][] = [foot, top];
  for (let i = 0; i < foot.length; i++) {
    const j = (i + 1) % foot.length;
    polys.push([foot[i], foot[j], top[j], top[i]]);
  }
  return polys;
}

const deskSurface = (color: RGB, plankMm: number): Surface => ({
  pts: [v3(-1600, 0, -1600), v3(1600, 0, -1600), v3(1600, 0, 1600), v3(-1600, 0, 1600)],
  color,
  texture: "planks",
  plank: { widthMm: plankMm, along: "x" },
});

function lightAngle(camera: Camera, point: Vec3): number {
  const p = makeProjector(camera);
  const a = p.project(point);
  const b = p.project(v3(point.x + LIGHT.x * 100, point.y + LIGHT.y * 100, point.z + LIGHT.z * 100));
  return (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI;
}

// ---------------------------------------------------------------------------
// Laptop (closed, lid up)
// ---------------------------------------------------------------------------

function laptopScene(input: SceneInput): MockupScene {
  const place: Placement = { x: 0, y: 0, z: 0, yawDeg: 13 };
  const lid = { w: 310, d: 215, t: 15 };
  const outline = roundedRect(lid.w, lid.d, 9);
  const faces = slabFaces(outline, 0, lid.t, place, { top: [190, 193, 199], side: [150, 153, 160], bottom: [60, 60, 62], sheenTop: 0.5, sheenSide: 0.3, edge: "rgba(255,255,255,0.35)" }, 1, 1);
  // a faint inset band along the lid's rim, like an anodised bevel
  faces.push(flatFace(roundedRect(lid.w - 6, lid.d - 6, 7), lid.t + 0.02, place, [201, 204, 209], 1, 1, { sheen: 0.55 }));

  const scale = fitOnSurface({ outline, w: input.widthMm, h: input.heightMm, cu: -38, cv: -6, rotDeg: -8, inset: 14, maxW: lid.w * 0.8, maxH: lid.d * 0.8 });
  const w = input.widthMm * scale;
  const h = input.heightMm * scale;
  const corners = flatDecal(place, lid.t, -38, -6, w, h, -8);
  const target = toWorld(place, 0, lid.t, 0);
  const aim = aimed(input, target, corners, 660);
  const camera = orbitCamera({ target: aim.target, distance: aim.distance, elevationDeg: 47, yawDeg: -16, fovDeg: 30, width: input.width ?? W, height: input.height ?? H });
  return {
    kind: "laptop",
    camera,
    light: LIGHT,
    lightAngleDeg: lightAngle(camera, target),
    surfaces: [deskSurface([176, 138, 98], 95)],
    shadows: [
      { polys: prismShadow(outline, lid.t, place), blurMm: 16, alpha: 0.34 },
      { polys: prismShadow(roundedRect(lid.w + 3, lid.d + 3, 10), 1.5, place), blurMm: 3, alpha: 0.38 },
    ],
    faces,
    stems: [],
    decal: { corners, widthMm: w, heightMm: h, scale, note: scale < 0.999 ? `Shown at ${Math.round(scale * 100)}% of its real size so it fits on the lid.` : undefined },
    hostSurface: outline.map(([x, z]) => toWorld(place, x, lid.t, z)),
    hostSizeMm: { width: lid.w, height: lid.d },
  };
}

// ---------------------------------------------------------------------------
// Phone (back up)
// ---------------------------------------------------------------------------

function phoneScene(input: SceneInput): MockupScene {
  const place: Placement = { x: 0, y: 0, z: 0, yawDeg: -23 };
  const body = { w: 71, d: 147, t: 8 };
  const outline = roundedRect(body.w, body.d, 11);
  const faces = slabFaces(outline, 0, body.t, place, { top: [118, 134, 122], side: [172, 174, 178], bottom: [30, 30, 32], sheenTop: 0.35, sheenSide: 0.55, edge: "rgba(255,255,255,0.3)" }, 1, 1);
  // the camera plateau, top-left, with three lenses
  const plateauOutline = roundedRect(34, 34, 9).map(([x, z]) => [x - 14, z - 52] as [number, number]);
  faces.push(...slabFaces(plateauOutline, body.t, body.t + 1.4, place, { top: [74, 86, 78], side: [58, 66, 60], sheenTop: 0.5, edge: "rgba(255,255,255,0.22)" }, 2, 2));
  const lensAt: Array<[number, number]> = [
    [-22, -60],
    [-22, -44],
    [-6, -52],
  ];
  for (const [lx, lz] of lensAt) {
    faces.push(flatFace(circle(6.6).map(([x, z]) => [x + lx, z + lz] as [number, number]), body.t + 1.6, place, [42, 44, 48], 3, 3, { edge: "rgba(210,215,222,0.65)" }));
    faces.push(flatFace(circle(3.4).map(([x, z]) => [x + lx, z + lz] as [number, number]), body.t + 1.65, place, [14, 18, 30], 4, 4, { sheen: 0.8 }));
  }

  const bump = (x: number, z: number) => x < -14 + 17 + 5 && z < -52 + 17 + 6; // the camera plateau and a margin around it
  const scale = fitOnSurface({ outline, w: input.widthMm, h: input.heightMm, cu: 0, cv: 24, rotDeg: 4, inset: 5, maxW: body.w * 0.82, maxH: body.d * 0.46, avoid: bump });
  const w = input.widthMm * scale;
  const h = input.heightMm * scale;
  const corners = flatDecal(place, body.t, 0, 24, w, h, 4);
  const target = toWorld(place, 0, body.t, 0);
  const aim = aimed(input, target, corners, 470);
  const camera = orbitCamera({ target: aim.target, distance: aim.distance, elevationDeg: 52, yawDeg: 14, fovDeg: 30, width: input.width ?? W, height: input.height ?? H });
  return {
    kind: "phone",
    camera,
    light: LIGHT,
    lightAngleDeg: lightAngle(camera, target),
    surfaces: [deskSurface([205, 201, 193], 120)],
    shadows: [
      { polys: prismShadow(outline, body.t, place), blurMm: 9, alpha: 0.32 },
      { polys: prismShadow(roundedRect(body.w + 1.5, body.d + 1.5, 11), 1, place), blurMm: 2, alpha: 0.4 },
    ],
    faces,
    stems: [],
    decal: { corners, widthMm: w, heightMm: h, scale, note: scale < 0.999 ? `Shown at ${Math.round(scale * 100)}% of its real size so it fits on the phone.` : undefined },
    hostSurface: outline.map(([x, z]) => toWorld(place, x, body.t, z)),
    hostSizeMm: { width: body.w, height: body.d },
  };
}

// ---------------------------------------------------------------------------
// Notebook (closed hardcover)
// ---------------------------------------------------------------------------

function notebookScene(input: SceneInput): MockupScene {
  const place: Placement = { x: 0, y: 0, z: 0, yawDeg: 9 };
  const nb = { w: 148, d: 210, pages: 14, cover: 2.4 };
  const top = nb.pages + nb.cover * 2;
  const outline = roundedRect(nb.w, nb.d, 5);
  const faces: Face[] = [];
  // covers (bottom and top), and the page block between them, set in a little
  faces.push(...slabFaces(outline, 0, nb.cover, place, { top: [70, 82, 104], side: [60, 70, 90] }, 1, 1));
  faces.push(...slabFaces(roundedRect(nb.w - 5, nb.d - 5, 3), nb.cover, nb.cover + nb.pages, place, { top: [240, 233, 218], side: [236, 228, 211], sideLines: 14 }, 1, 2));
  faces.push(...slabFaces(outline, nb.cover + nb.pages, top, place, { top: [74, 88, 112], side: [58, 68, 88], sheenTop: 0.22, sheenSide: 0.2, edge: "rgba(255,255,255,0.12)" }, 1, 3));
  // the spine crease and the elastic band, printed on the cover as flat shapes
  faces.push(flatFace([[-nb.w / 2 + 11, -nb.d / 2 + 1.5], [-nb.w / 2 + 14, -nb.d / 2 + 1.5], [-nb.w / 2 + 14, nb.d / 2 - 1.5], [-nb.w / 2 + 11, nb.d / 2 - 1.5]], top + 0.03, place, [52, 63, 84], 1, 3));
  faces.push(flatFace([[nb.w / 2 - 26, -nb.d / 2], [nb.w / 2 - 21, -nb.d / 2], [nb.w / 2 - 21, nb.d / 2], [nb.w / 2 - 26, nb.d / 2]], top + 0.04, place, [34, 38, 48], 1, 3, { sheen: 0.25 }));

  // keep clear of the spine crease (left) and the elastic band (right)
  const band = (x: number) => x > nb.w / 2 - 28 || x < -nb.w / 2 + 16;
  const scale = fitOnSurface({ outline, w: input.widthMm, h: input.heightMm, cu: -14, cv: 14, rotDeg: 6, inset: 6, maxW: nb.w * 0.62, maxH: nb.d * 0.5, avoid: (x) => band(x) });
  const w = input.widthMm * scale;
  const h = input.heightMm * scale;
  const corners = flatDecal(place, top, -14, 14, w, h, 6);
  const target = toWorld(place, 0, top, 0);
  const aim = aimed(input, target, corners, 610);
  const camera = orbitCamera({ target: aim.target, distance: aim.distance, elevationDeg: 50, yawDeg: -22, fovDeg: 30, width: input.width ?? W, height: input.height ?? H });
  return {
    kind: "notebook",
    camera,
    light: LIGHT,
    lightAngleDeg: lightAngle(camera, target),
    surfaces: [deskSurface([226, 214, 194], 105)],
    shadows: [
      { polys: prismShadow(outline, top, place), blurMm: 13, alpha: 0.3 },
      { polys: prismShadow(roundedRect(nb.w + 2, nb.d + 2, 6), 1, place), blurMm: 2.5, alpha: 0.38 },
    ],
    faces,
    stems: [],
    decal: { corners, widthMm: w, heightMm: h, scale, note: scale < 0.999 ? `Shown at ${Math.round(scale * 100)}% of its real size so it fits on the cover.` : undefined },
    hostSurface: outline.map(([x, z]) => toWorld(place, x, top, z)),
    hostSizeMm: { width: nb.w, height: nb.d },
  };
}

// ---------------------------------------------------------------------------
// Wall (poster in a living room)
// ---------------------------------------------------------------------------

const HANG_COLORS: Record<Exclude<NonNullable<SceneInput["hang"]>, "rails" | "none">, RGB> = {
  black: [28, 28, 30],
  white: [244, 242, 238],
  oak: [190, 150, 104],
};

function wallScene(input: SceneInput): MockupScene {
  const width = input.width ?? W;
  const height = input.height ?? H;
  const pw = input.widthMm;
  const ph = input.heightMm;
  const consoleTop = 740;
  const gap = 230;
  const cx = 100;
  const cy = consoleTop + gap + ph / 2;
  const zPoster = 24;

  const faces: Face[] = [];
  // console table
  const cw = 1300;
  const cd = 380;
  const consolePlace: Placement = { x: cx, y: 0, z: cd / 2 + 4, yawDeg: 0 };
  const oak: SlabColors = { top: [207, 172, 130], side: [186, 150, 108], sheenTop: 0.18 };
  faces.push(...boxFaces(cw, 30, cd, { ...consolePlace, y: consoleTop - 30 }, oak, 2, 10));
  faces.push(...boxFaces(30, consoleTop - 30, cd - 20, { ...consolePlace, x: cx - cw / 2 + 15 }, oak, 1, 11));
  faces.push(...boxFaces(30, consoleTop - 30, cd - 20, { ...consolePlace, x: cx + cw / 2 - 15 }, oak, 1, 12));
  faces.push(...boxFaces(cw - 60, 24, cd - 40, { ...consolePlace, y: 170 }, oak, 1, 13));
  // things on the console
  const vase = circle(54).map(([x, z]) => [x, z] as [number, number]);
  faces.push(...slabFaces(vase, 0, 240, { x: cx - 400, y: consoleTop, z: cd / 2 + 4, yawDeg: 0 }, { top: [186, 108, 78], side: [199, 121, 86], sheenSide: 0.45 }, 2, 20));
  const books: Array<[number, number, number, RGB, number]> = [
    [250, 34, 175, [234, 226, 208], 4],
    [225, 26, 160, [138, 156, 132], -7],
    [205, 22, 150, [198, 124, 96], 6],
  ];
  let by = consoleTop;
  books.forEach(([bw, bh, bd, color, yaw], i) => {
    faces.push(...boxFaces(bw, bh, bd, { x: cx + 400, y: by, z: cd / 2 + 4, yawDeg: yaw }, { top: color, side: [color[0] - 22, color[1] - 22, color[2] - 22] as RGB, sideLines: 3 }, 2 + i, 30 + i));
    by += bh;
  });
  // floor rug
  const rug = flatFace([[-1000, -700], [1000, -700], [1000, 700], [-1000, 700]], 0.6, { x: cx, y: 0, z: 1650, yawDeg: 0 }, [226, 219, 205], 0, 40);
  // a potted plant on the floor
  const potPlace: Placement = { x: cx - 1020, y: 0, z: 330, yawDeg: 0 };
  faces.push(...slabFaces(circle(125), 0, 270, potPlace, { top: [60, 50, 44], side: [225, 218, 205], sheenSide: 0.3 }, 2, 50));
  const stems: Stem[] = [];
  const leafColors: RGB[] = [[74, 104, 70], [92, 124, 82], [60, 90, 62], [104, 134, 88]];
  for (let i = 0; i < 9; i++) {
    const angle = ((i / 9) * 2 - 1) * 1.15;
    const lean = Math.sin(angle) * 300;
    const reach = 380 + (i % 3) * 120;
    const base = v3(potPlace.x + Math.sin(angle) * 40, 270, potPlace.z);
    const tip = v3(base.x + lean, 270 + reach, potPlace.z - 40 + (i % 2) * 70);
    const ctrl = (a: Vec3, b: Vec3, t: number): Vec3 => v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
    // a leaf is a thin lens-shaped polygon along the stem
    const mid = ctrl(base, tip, 0.55);
    const spread = 70;
    faces.push({
      pts: [base, v3(mid.x - spread, mid.y, mid.z + 6), tip, v3(mid.x + spread, mid.y, mid.z - 6)],
      normal: v3(0, 0.2, 1),
      color: leafColors[i % leafColors.length],
      sheen: 0.4,
      layer: 3,
      group: 60 + i,
    });
  }
  // dried stems in the vase
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.18;
    const base = v3(cx - 400, consoleTop + 240, cd / 2 + 4);
    stems.push({
      pts: [base, v3(base.x + Math.sin(a) * 160, base.y + 250, base.z + 12 * i - 20), v3(base.x + Math.sin(a) * 300 + (i % 2 ? 30 : -20), base.y + 520 + (i % 3) * 60, base.z + 10 * i - 20)],
      color: i % 2 ? "rgba(206,182,140,0.95)" : "rgba(184,150,104,0.95)",
      widthPx: 3,
    });
  }
  // skirting board
  faces.push(...boxFaces(7000, 95, 16, { x: 0, y: 0, z: 8, yawDeg: 0 }, { top: [240, 238, 232], side: [236, 233, 226] }, 0, 70));

  // the poster, and how it hangs
  const decalCorners: [Vec3, Vec3, Vec3, Vec3] = [v3(cx - pw / 2, cy + ph / 2, zPoster), v3(cx + pw / 2, cy + ph / 2, zPoster), v3(cx + pw / 2, cy - ph / 2, zPoster), v3(cx - pw / 2, cy - ph / 2, zPoster)];
  const hang = input.hang ?? "none"; // hardware or a frame only when the administrator picks one
  if (hang === "rails") {
    const rail: SlabColors = { top: [196, 160, 118], side: [176, 140, 98], sheenTop: 0.3 };
    faces.push(...boxFaces(pw + 10, 14, 14, { x: cx, y: cy + ph / 2 - 3, z: zPoster + 6, yawDeg: 0 }, rail, 3, 80));
    faces.push(...boxFaces(pw + 10, 14, 14, { x: cx, y: cy - ph / 2 - 11, z: zPoster + 6, yawDeg: 0 }, rail, 3, 81));
  } else if (hang !== "none") {
    const t = 22;
    const c = HANG_COLORS[hang];
    const side: RGB = [c[0] * 0.82, c[1] * 0.82, c[2] * 0.82] as RGB;
    const bar: SlabColors = { top: c, side, sheenTop: 0.3 };
    faces.push(...boxFaces(pw + t * 2, t, 30, { x: cx, y: cy + ph / 2, z: zPoster - 10, yawDeg: 0 }, bar, 3, 82));
    faces.push(...boxFaces(pw + t * 2, t, 30, { x: cx, y: cy - ph / 2 - t, z: zPoster - 10, yawDeg: 0 }, bar, 3, 83));
    faces.push(...boxFaces(t, ph, 30, { x: cx - pw / 2 - t / 2, y: cy - ph / 2, z: zPoster - 10, yawDeg: 0 }, bar, 3, 84));
    faces.push(...boxFaces(t, ph, 30, { x: cx + pw / 2 + t / 2, y: cy - ph / 2, z: zPoster - 10, yawDeg: 0 }, bar, 3, 85));
  }

  // keep the room the same real size whatever the poster: the camera moves, the furniture does not
  const fov = 34;
  const focal = height / 2 / Math.tan((fov * Math.PI) / 360);
  const distance = Math.min(5200, Math.max(2500, (focal * ph) / (0.38 * height)));
  const target = v3(cx, Math.min(1500, Math.max(1100, cy - 60)), 0);
  const camera = orbitCamera({ target, distance, elevationDeg: 4, yawDeg: -17, fovDeg: fov, width, height });
  const wallPts = [v3(-3500, 0, 0), v3(3500, 0, 0), v3(3500, 2700, 0), v3(-3500, 2700, 0)];
  const floorPts = [v3(-3500, 0, 0), v3(3500, 0, 0), v3(3500, 0, 6500), v3(-3500, 0, 6500)];
  const consoleFoot = roundedRect(cw, cd, 2).map(([x, z]) => [x, z] as [number, number]);
  return {
    kind: "wall",
    camera,
    light: norm(v3(0.55, 0.6, 0.58)),
    lightAngleDeg: 40,
    surfaces: [
      { pts: wallPts, color: [233, 226, 214], texture: "plaster" },
      { pts: floorPts, color: [196, 160, 120], texture: "planks", plank: { widthMm: 140, along: "z" } },
      { pts: rug.pts, color: [226, 219, 205], texture: "rug" },
    ],
    shadows: [
      { polys: prismShadow(consoleFoot, 30, { x: cx, y: 0, z: cd / 2 + 4, yawDeg: 0 }), blurMm: 40, alpha: 0.22 },
      { polys: [[v3(cx - cw / 2, 0.1, 6), v3(cx + cw / 2 + 60, 0.1, 6), v3(cx + cw / 2 + 140, 0.1, cd + 90), v3(cx - cw / 2 + 80, 0.1, cd + 90)]], blurMm: 55, alpha: 0.2 },
    ],
    faces,
    stems,
    windowLight: [v3(cx + 380, 2150, 0), v3(cx + 1500, 2250, 0), v3(cx + 1750, 380, 0), v3(cx + 640, 330, 0)],
    decal: { corners: decalCorners, widthMm: pw, heightMm: ph, scale: 1 },
    hostSurface: wallPts,
    hostSizeMm: { width: 7000, height: 2700 },
  };
}

export function buildMockupScene(kind: MockupKind, input: SceneInput): MockupScene {
  switch (kind) {
    case "laptop":
      return laptopScene(input);
    case "phone":
      return phoneScene(input);
    case "notebook":
      return notebookScene(input);
    case "wall":
      return wallScene(input);
  }
}

