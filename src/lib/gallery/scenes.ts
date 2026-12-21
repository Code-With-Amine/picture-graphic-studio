/**
 * The built-in scenes: real photographs of a room (a bedroom wall, a desk, a shelf, a sideboard), shipped with the app
 * in `public/scenes`. For each one the four corners of the spot where a framed poster hangs, and the side its shadow
 * falls on, were marked once, below. The gallery places the product's framed poster there, in perspective, with a
 * cast shadow and the photo's own light and grain. Nothing has to be uploaded or configured.
 */

export type ShadowSide = "left" | "right" | "none";
export interface Pt {
  x: number;
  y: number;
}
export type Corners = [Pt, Pt, Pt, Pt];

export interface SceneSpec {
  id: string;
  /** Where the photograph is served from. */
  src: string;
  /** The part of the photo that is shown (same 4:5 shape as the photo), as 0..1 of the photo: left, top, width. */
  crop: { x: number; y: number; s: number };
  /** The poster spot, clockwise from the top left, 0..1 of the WHOLE photo. */
  corners: Corners;
  shadow: ShadowSide;
}

/** The spot's corners inside the shown part of the photo, 0..1 of the picture the gallery makes. */
export function cropCorners(s: Pick<SceneSpec, "crop" | "corners">): Corners {
  const { x, y, s: k } = s.crop;
  return s.corners.map((p) => ({ x: (p.x - x) / k, y: (p.y - y) / k })) as Corners;
}

/** Every scene photo is used at this size (4:5, like every gallery picture). */
export const SCENE_SIZE = { width: 1600, height: 2000 } as const;

/** The supplied photographs are all this size in pixels; the marks below are in these pixels. */
const PHOTO = { w: 895, h: 1120 } as const;
/** An upright spot: left, top, right, bottom in photo pixels. */
const spot = (l: number, t: number, r: number, b: number): Corners => [
  { x: l / PHOTO.w, y: t / PHOTO.h },
  { x: r / PHOTO.w, y: t / PHOTO.h },
  { x: r / PHOTO.w, y: b / PHOTO.h },
  { x: l / PHOTO.w, y: b / PHOTO.h },
];
/** The shown part: its left and top in photo pixels and its width (the height follows, 4:5 like the photo). */
const crop = (x: number, y: number, w: number) => ({ x: x / PHOTO.w, y: y / PHOTO.h, s: w / PHOTO.w });

/**
 * Each scene is shown zoomed in (about 78% of the photo) so the poster is large: a poster as wide as its spot is
 * about 1010 px wide in the 1600 px picture.
 * The light comes from the window on the left in all four photographs, so every shadow falls to the right.
 * The first scene is the default.
 */
export const BUILT_IN_SCENES: readonly SceneSpec[] = [
  { id: "bedroom", src: "/scenes/bedroom.jpg", crop: crop(100, 40, 698), corners: spot(235, 80, 675, 630), shadow: "right" },
  { id: "sideboard", src: "/scenes/sideboard.jpg", crop: crop(197, 92, 698), corners: spot(410, 150, 850, 700), shadow: "right" },
  { id: "desk", src: "/scenes/desk.jpg", crop: crop(100, 100, 698), corners: spot(300, 160, 740, 710), shadow: "right" },
  { id: "shelf", src: "/scenes/shelf.jpg", crop: crop(150, 20, 698), corners: spot(345, 80, 785, 580), shadow: "right" },
];
export const DEFAULT_SCENE = BUILT_IN_SCENES[0];

/**
 * The two rooms an artwork is shown in: the same two every time for the same artwork, but different artworks start at
 * different scenes, so the shop does not repeat one wall. The two are always different rooms (half the list apart).
 */
export function pickScenes(seed: number, scenes: readonly SceneSpec[] = BUILT_IN_SCENES): { wall: SceneSpec; lifestyle: SceneSpec } {
  const n = scenes.length;
  const start = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) % n : 0;
  return { wall: scenes[start], lifestyle: scenes[(start + Math.floor(n / 2)) % n] };
}

/** A usable quad: not folded or collapsed, and big enough to show a poster. */
export function cornersProblem(c: Corners): string | null {
  const cross = (a: Pt, b: Pt, d: Pt) => (b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x);
  const signs = [cross(c[0], c[1], c[2]), cross(c[1], c[2], c[3]), cross(c[2], c[3], c[0]), cross(c[3], c[0], c[1])];
  if (!(signs.every((v) => v > 0) || signs.every((v) => v < 0))) return "The four corners must go around the poster spot in order (top left, top right, bottom right, bottom left) without crossing.";
  const w = Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y);
  const h = Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y);
  if (w < 0.08 || h < 0.06) return "That spot is too small for a poster. Mark the whole area where the frame should hang.";
  return null;
}

// ---- perspective ----------------------------------------------------------------------------------------------------

/** The 3×3 matrix (row-major, last entry 1) that maps the rectangle 0..w × 0..h onto the quad. */
export function homography(w: number, h: number, quad: Corners): number[] {
  const src = [[0, 0], [w, 0], [w, h], [0, h]];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const { x: X, y: Y } = quad[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(Y);
  }
  const s = solve(A, b);
  return [s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], 1];
}

export function applyHomography(m: number[], x: number, y: number): Pt {
  const d = m[6] * x + m[7] * y + 1;
  return { x: (m[0] * x + m[1] * y + m[2]) / d, y: (m[3] * x + m[4] * y + m[5]) / d };
}

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const pv = M[c][c] || 1e-12;
    for (let k = c; k <= n; k++) M[c][k] /= pv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row) => row[n]);
}

/** The shape (width ÷ height) of the marked spot, from the average lengths of its edges. */
export function quadAspect(c: Corners): number {
  const d = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
  return (d(c[0], c[1]) + d(c[3], c[2])) / (d(c[0], c[3]) + d(c[1], c[2]));
}
