/**
 * Paints a MockupScene onto a canvas: the room or desk, soft shadows, shaded objects. Browser only.
 * The artwork itself is NOT drawn here: the existing preview compositor warps it onto the scene
 * afterwards, so it gets the scene's own lighting, grain and cast shadow.
 */
import type { Point } from "@/lib/preview/geometry";
import type { Face, RGB } from "./shapes";
import type { MockupScene, Surface } from "./scenes";
import { dot, makeProjector, sub, v3, type Projector, type Vec3 } from "./vec";

const NEAR = 60;

/** Cuts a 3D polygon to the part in front of the camera so nothing projects from behind it. */
export function clipToNear(pts: Vec3[], proj: Projector, near = NEAR): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const da = proj.project(a).depth - near;
    const db = proj.project(b).depth - near;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      out.push(v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t));
    }
  }
  return out;
}

const rgb = (c: RGB, k = 1, a = 1) => `rgba(${Math.max(0, Math.min(255, Math.round(c[0] * k)))},${Math.max(0, Math.min(255, Math.round(c[1] * k)))},${Math.max(0, Math.min(255, Math.round(c[2] * k)))},${a})`;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function path(ctx: CanvasRenderingContext2D, pts: Point[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

const screen = (proj: Projector, pts: Vec3[]): Point[] => clipToNear(pts, proj).map((p) => proj.project(p));

function paintSurface(ctx: CanvasRenderingContext2D, proj: Projector, surface: Surface, scene: MockupScene, seed: number) {
  const poly = screen(proj, surface.pts);
  if (poly.length < 3) return;
  const xs = surface.pts.map((p) => p.x);
  const zs = surface.pts.map((p) => p.z);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const y = surface.pts[0].y;
  const onWall = surface.pts.every((p) => p.z === 0) && surface.pts.some((p) => p.y !== surface.pts[0].y);
  ctx.save();
  path(ctx, poly);
  ctx.clip();

  // base tone with a gentle fall-off so the surface is not flat
  const bounds = poly.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
  const g = ctx.createLinearGradient(bounds.x0, bounds.y0, bounds.x1, bounds.y1);
  g.addColorStop(0, rgb(surface.color, 1.06));
  g.addColorStop(0.55, rgb(surface.color, 1));
  g.addColorStop(1, rgb(surface.color, 0.86));
  ctx.fillStyle = g;
  ctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);

  if (surface.texture === "planks" && surface.plank) {
    const rand = rng(seed + Math.round(surface.color[0]));
    const w = surface.plank.widthMm;
    const along = surface.plank.along;
    const lo = along === "x" ? minZ : minX;
    const hi = along === "x" ? maxZ : maxX;
    for (let t = lo, i = 0; t < hi; t += w, i++) {
      const tint = 0.9 + rand() * 0.16;
      const quad =
        along === "x"
          ? [v3(minX, y, t), v3(maxX, y, t), v3(maxX, y, t + w), v3(minX, y, t + w)]
          : [v3(t, y, minZ), v3(t + w, y, minZ), v3(t + w, y, maxZ), v3(t, y, maxZ)];
      const q = screen(proj, quad);
      if (q.length < 3) continue;
      path(ctx, q);
      ctx.fillStyle = rgb(surface.color, tint, 0.55);
      ctx.fill();
      ctx.strokeStyle = "rgba(40,24,10,0.16)";
      ctx.lineWidth = 1.1;
      ctx.stroke();
      // a few staggered end joints
      if (rand() < 0.5) {
        const span = hi === lo ? 0 : 1;
        const u = (along === "x" ? minX : minZ) + rand() * ((along === "x" ? maxX - minX : maxZ - minZ) * span);
        const a = along === "x" ? v3(u, y, t) : v3(t, y, u);
        const b = along === "x" ? v3(u, y, t + w) : v3(t + w, y, u);
        const pa = proj.project(a);
        const pb = proj.project(b);
        if (pa.depth > NEAR && pb.depth > NEAR) {
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.strokeStyle = "rgba(40,24,10,0.14)";
          ctx.stroke();
        }
      }
    }
    // a soft sheen across the desk or floor where the light lands
    const sheen = ctx.createRadialGradient((bounds.x0 + bounds.x1) / 2, bounds.y0 + (bounds.y1 - bounds.y0) * 0.35, 10, (bounds.x0 + bounds.x1) / 2, bounds.y0 + (bounds.y1 - bounds.y0) * 0.35, (bounds.x1 - bounds.x0) * 0.6);
    sheen.addColorStop(0, "rgba(255,246,230,0.18)");
    sheen.addColorStop(1, "rgba(255,246,230,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
  } else if (surface.texture === "plaster" && onWall) {
    // light falls off toward the left of the wall and toward the ceiling
    const wall = ctx.createLinearGradient(bounds.x0, 0, bounds.x1, 0);
    wall.addColorStop(0, "rgba(120,100,80,0.16)");
    wall.addColorStop(0.5, "rgba(255,255,255,0.03)");
    wall.addColorStop(1, "rgba(255,250,240,0.10)");
    ctx.fillStyle = wall;
    ctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
    const top = ctx.createLinearGradient(0, bounds.y0, 0, bounds.y1);
    top.addColorStop(0, "rgba(90,74,58,0.18)");
    top.addColorStop(0.35, "rgba(90,74,58,0)");
    top.addColorStop(1, "rgba(90,74,58,0.10)");
    ctx.fillStyle = top;
    ctx.fillRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
  } else if (surface.texture === "rug") {
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(120,104,84,0.30)";
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const ring = surface.pts.map((p) => v3(cx + (p.x - cx) * 0.93, p.y + 0.1, cz + (p.z - cz) * 0.93));
    path(ctx, screen(proj, ring));
    ctx.stroke();
  }

  void scene;
  ctx.restore();
}

function paintWindowLight(ctx: CanvasRenderingContext2D, proj: Projector, pts: Vec3[]) {
  const poly = screen(proj, pts);
  if (poly.length < 3) return;
  const size = Math.hypot(poly[0].x - poly[2].x, poly[0].y - poly[2].y);
  ctx.save();
  ctx.filter = `blur(${Math.max(4, size * 0.012).toFixed(1)}px)`;
  path(ctx, poly);
  ctx.fillStyle = "rgba(255,244,214,0.30)";
  ctx.fill();
  // window bars: a vertical and a horizontal strip of shade inside the light
  const mid = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const [tl, tr, br, bl] = poly.length === 4 ? poly : [poly[0], poly[1], poly[2], poly[3] ?? poly[2]];
  ctx.strokeStyle = "rgba(90,70,50,0.10)";
  ctx.lineWidth = Math.max(4, size * 0.02);
  for (const t of [0.5]) {
    ctx.beginPath();
    const a = mid(tl, tr, t);
    const b = mid(bl, br, t);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.beginPath();
  const l = mid(tl, bl, 0.42);
  const r = mid(tr, br, 0.42);
  ctx.moveTo(l.x, l.y);
  ctx.lineTo(r.x, r.y);
  ctx.stroke();
  ctx.restore();
}

function paintShadows(ctx: CanvasRenderingContext2D, proj: Projector, scene: MockupScene) {
  const { width, height } = scene.camera;
  for (const shadow of scene.shadows) {
    const layer = document.createElement("canvas");
    layer.width = width;
    layer.height = height;
    const lctx = layer.getContext("2d")!;
    lctx.fillStyle = "#000";
    let depthSum = 0;
    let n = 0;
    for (const poly of shadow.polys) {
      const p = screen(proj, poly);
      if (p.length < 3) continue;
      path(lctx, p);
      lctx.fill();
      depthSum += proj.project(poly[0]).depth;
      n++;
    }
    if (!n) continue;
    const blur = Math.max(0.6, shadow.blurMm * proj.pxPerMm(depthSum / n));
    ctx.save();
    ctx.filter = `blur(${blur.toFixed(2)}px)`;
    ctx.globalAlpha = shadow.alpha;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }
}

function paintFace(ctx: CanvasRenderingContext2D, proj: Projector, face: Face, scene: MockupScene) {
  const pts = screen(proj, face.pts);
  if (pts.length < 3) return;
  const lambert = Math.max(0, dot(face.normal, scene.light));
  const k = 0.52 + 0.58 * lambert;
  ctx.save();
  path(ctx, pts);
  ctx.fillStyle = rgb(face.color, k);
  ctx.fill();
  ctx.clip();
  const box = pts.reduce((b, p) => ({ x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
  if (face.sheen) {
    const g = ctx.createLinearGradient(box.x0, box.y0, box.x1, box.y1);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.38, `rgba(255,255,255,${(face.sheen * 0.34).toFixed(3)})`);
    g.addColorStop(0.62, "rgba(255,255,255,0)");
    g.addColorStop(1, `rgba(0,0,0,${(face.sheen * 0.1).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  }
  if (face.lines && face.pts.length === 4) {
    const [a, b, c, d] = pts;
    ctx.strokeStyle = "rgba(110,96,74,0.32)";
    ctx.lineWidth = 0.8;
    for (let i = 1; i <= face.lines; i++) {
      const t = i / (face.lines + 1);
      ctx.beginPath();
      ctx.moveTo(a.x + (d.x - a.x) * t, a.y + (d.y - a.y) * t);
      ctx.lineTo(b.x + (c.x - b.x) * t, b.y + (c.y - b.y) * t);
      ctx.stroke();
    }
  }
  ctx.restore();
  if (face.edge) {
    ctx.save();
    path(ctx, pts);
    ctx.strokeStyle = face.edge;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }
}

/** Faces to draw, in order: objects by layer then distance (far first), faces of an object far to near, back faces dropped. */
export function orderedFaces(scene: MockupScene, proj: Projector): Face[] {
  const cam = scene.camera.position;
  const depthOf = (f: Face) => proj.project({ x: f.pts.reduce((s, p) => s + p.x, 0) / f.pts.length, y: f.pts.reduce((s, p) => s + p.y, 0) / f.pts.length, z: f.pts.reduce((s, p) => s + p.z, 0) / f.pts.length }).depth;
  const visible = scene.faces.filter((f) => {
    const c = v3(f.pts.reduce((s, p) => s + p.x, 0) / f.pts.length, f.pts.reduce((s, p) => s + p.y, 0) / f.pts.length, f.pts.reduce((s, p) => s + p.z, 0) / f.pts.length);
    return dot(f.normal, sub(cam, c)) > 0;
  });
  const groups = new Map<number, Face[]>();
  for (const f of visible) (groups.get(f.group) ?? groups.set(f.group, []).get(f.group)!).push(f);
  const list = [...groups.values()].map((faces) => ({ faces, layer: faces[0].layer, depth: Math.min(...faces.map(depthOf)) }));
  list.sort((a, b) => a.layer - b.layer || b.depth - a.depth);
  return list.flatMap((g) => g.faces.sort((a, b) => depthOf(b) - depthOf(a)));
}

export function paintScene(ctx: CanvasRenderingContext2D, scene: MockupScene, seed = 7): void {
  const proj = makeProjector(scene.camera);
  const { width, height } = scene.camera;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const base = scene.surfaces[0]?.color ?? [200, 200, 200];
  ctx.fillStyle = rgb(base);
  ctx.fillRect(0, 0, width, height);
  for (const surface of scene.surfaces) paintSurface(ctx, proj, surface, scene, seed);
  if (scene.windowLight) paintWindowLight(ctx, proj, scene.windowLight);
  paintShadows(ctx, proj, scene);
  for (const face of orderedFaces(scene, proj)) paintFace(ctx, proj, face, scene);
  for (const stem of scene.stems) {
    const p = stem.pts.map((q) => proj.project(q));
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    ctx.quadraticCurveTo(p[1].x, p[1].y, p[2].x, p[2].y);
    ctx.strokeStyle = stem.color;
    ctx.lineWidth = stem.widthPx;
    ctx.lineCap = "round";
    ctx.stroke();
    // a seed head
    ctx.beginPath();
    ctx.ellipse(p[2].x, p[2].y, stem.widthPx * 1.4, stem.widthPx * 3.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = stem.color;
    ctx.fill();
  }
  // a soft vignette so the eye settles on the object
  const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.hypot(width, height) * 0.62);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(30,20,10,0.20)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
