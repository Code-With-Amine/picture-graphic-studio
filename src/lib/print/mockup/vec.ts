/**
 * A tiny pinhole camera. World units are millimetres; x points right, y up, z toward the viewer.
 * Pure maths (no canvas), so everything the mockups promise about size and perspective can be tested.
 */
import type { Point } from "@/lib/preview/geometry";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a: Vec3, s: number): Vec3 => v3(a.x * s, a.y * s, a.z * s);
export const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
export const norm = (a: Vec3): Vec3 => {
  const l = length(a) || 1;
  return v3(a.x / l, a.y / l, a.z / l);
};

export interface Camera {
  position: Vec3;
  target: Vec3;
  /** Vertical field of view, degrees. */
  fovDeg: number;
  /** Output size in pixels. */
  width: number;
  height: number;
}

export interface Projected extends Point {
  /** Distance along the viewing direction (mm). Larger = farther. */
  depth: number;
}

export interface Projector {
  project(p: Vec3): Projected;
  /** Pixels per millimetre for a plane facing the camera at `depth`. */
  pxPerMm(depth: number): number;
  camera: Camera;
  forward: Vec3;
}

export function makeProjector(camera: Camera): Projector {
  const forward = norm(sub(camera.target, camera.position));
  const right = norm(cross(forward, v3(0, 1, 0)));
  const up = cross(right, forward);
  const focal = camera.height / 2 / Math.tan((camera.fovDeg * Math.PI) / 360);
  return {
    camera,
    forward,
    pxPerMm: (depth) => focal / depth,
    project(p) {
      const d = sub(p, camera.position);
      const depth = dot(d, forward);
      const safe = Math.max(depth, 1e-3);
      return { x: camera.width / 2 + (dot(d, right) / safe) * focal, y: camera.height / 2 - (dot(d, up) / safe) * focal, depth };
    },
  };
}

/** A camera on a sphere around `target`. yaw 0 looks along −z (from the viewer's side). */
export function orbitCamera(o: { target: Vec3; distance: number; elevationDeg: number; yawDeg: number; fovDeg: number; width: number; height: number }): Camera {
  const e = (o.elevationDeg * Math.PI) / 180;
  const a = (o.yawDeg * Math.PI) / 180;
  const offset = v3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  return { position: add(o.target, mul(offset, o.distance)), target: o.target, fovDeg: o.fovDeg, width: o.width, height: o.height };
}

// ---------------------------------------------------------------------------
// Placements: an object's own coordinates → the world
// ---------------------------------------------------------------------------

export interface Placement {
  x: number;
  y: number;
  z: number;
  /** Rotation about the vertical axis, degrees (counter-clockwise seen from above). */
  yawDeg: number;
}

export function toWorld(p: Placement, lx: number, ly: number, lz: number): Vec3 {
  const a = (p.yawDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return v3(p.x + lx * c + lz * s, p.y + ly, p.z - lx * s + lz * c);
}

export function directionToWorld(p: Placement, lx: number, ly: number, lz: number): Vec3 {
  return sub(toWorld(p, lx, ly, lz), toWorld(p, 0, 0, 0));
}
