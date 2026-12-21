import { directionToWorld, toWorld, v3, type Placement, type Vec3 } from "./vec";

export type RGB = [number, number, number];

export interface Face {
  pts: Vec3[];
  /** Outward unit normal. */
  normal: Vec3;
  color: RGB;
  /** 0–1: how much a soft highlight band crosses the face (metal, glossy cloth). */
  sheen?: number;
  /** Fine lines drawn across the face (page edges). */
  lines?: number;
  /** Hairline along the face's edges, for definition. */
  edge?: string;
  /** Faces of one object are sorted among themselves; objects are drawn in ascending layer, then far to near. */
  layer: number;
  group: number;
}

/** A rounded rectangle centred on the origin of the x–z plane, counter-clockwise seen from above. */
export function roundedRect(width: number, depth: number, radius: number, segments = 8): Array<[number, number]> {
  const r = Math.min(radius, width / 2, depth / 2);
  const hw = width / 2;
  const hd = depth / 2;
  const centres: Array<[number, number, number]> = [
    [hw - r, -hd + r, -90],
    [hw - r, hd - r, 0],
    [-hw + r, hd - r, 90],
    [-hw + r, -hd + r, 180],
  ];
  const out: Array<[number, number]> = [];
  for (const [cx, cz, start] of centres) {
    for (let i = 0; i <= segments; i++) {
      const a = ((start + (90 * i) / segments) * Math.PI) / 180;
      out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return out;
}

export function circle(radius: number, segments = 28): Array<[number, number]> {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius] as [number, number];
  });
}

const centroid2 = (pts: Array<[number, number]>): [number, number] => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

export interface SlabColors {
  top: RGB;
  side: RGB;
  bottom?: RGB;
  sheenTop?: number;
  sheenSide?: number;
  edge?: string;
  sideLines?: number;
}

/** A prism: `outline` (x–z) extruded from `y0` to `y1` in the object's own coordinates. */
export function slabFaces(outline: Array<[number, number]>, y0: number, y1: number, place: Placement, colors: SlabColors, layer: number, group: number): Face[] {
  const faces: Face[] = [];
  const [cx, cz] = centroid2(outline);
  faces.push({
    pts: outline.map(([x, z]) => toWorld(place, x, y1, z)),
    normal: directionToWorld(place, 0, 1, 0),
    color: colors.top,
    sheen: colors.sheenTop,
    edge: colors.edge,
    layer,
    group,
  });
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    if (Math.hypot(bx - ax, bz - az) < 1e-6) continue;
    const mx = (ax + bx) / 2 - cx;
    const mz = (az + bz) / 2 - cz;
    let nx = bz - az;
    let nz = -(bx - ax);
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const nl = Math.hypot(nx, nz) || 1;
    faces.push({
      pts: [toWorld(place, ax, y1, az), toWorld(place, bx, y1, bz), toWorld(place, bx, y0, bz), toWorld(place, ax, y0, az)],
      normal: directionToWorld(place, nx / nl, 0, nz / nl),
      color: colors.side,
      sheen: colors.sheenSide,
      lines: colors.sideLines,
      layer,
      group,
    });
  }
  if (colors.bottom) {
    faces.push({ pts: outline.map(([x, z]) => toWorld(place, x, y0, z)).reverse(), normal: directionToWorld(place, 0, -1, 0), color: colors.bottom, layer, group });
  }
  return faces;
}

export function boxFaces(w: number, h: number, d: number, place: Placement, colors: SlabColors, layer: number, group: number): Face[] {
  const outline: Array<[number, number]> = [
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
    [-w / 2, -d / 2],
  ];
  return slabFaces(outline, 0, h, place, colors, layer, group);
}

/** A flat polygon in the object's own coordinates at height `y`. */
export function flatFace(outline: Array<[number, number]>, y: number, place: Placement, color: RGB, layer: number, group: number, extra: Partial<Face> = {}): Face {
  return { pts: outline.map(([x, z]) => toWorld(place, x, y, z)), normal: directionToWorld(place, 0, 1, 0), color, layer, group, ...extra };
}

export const centreOf = (pts: Vec3[]): Vec3 => v3(pts.reduce((s, p) => s + p.x, 0) / pts.length, pts.reduce((s, p) => s + p.y, 0) / pts.length, pts.reduce((s, p) => s + p.z, 0) / pts.length);
