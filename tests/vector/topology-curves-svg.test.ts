import { describe, expect, it } from "vitest";
import { fitChain, smoothSeries, type CurveParams, type Seg } from "@/lib/vector/curves";
import { VOID } from "@/lib/vector/quantize";
import { paletteFromRgb } from "@/lib/vector/quantize";
import { fitAllChains } from "@/lib/vector/curves";
import { writeSvg } from "@/lib/vector/svg";
import { buildTopology, rawLoopArea } from "@/lib/vector/topology";
import { rand, renderSvg, wrapSvg } from "./harness";

// ---------------------------------------------------------------------------
// Topology
// ---------------------------------------------------------------------------

function checkInvariants(labels: Uint8Array, w: number, h: number) {
  const t = buildTopology(labels, w, h);
  // 1. each face's loops enclose exactly its pixels
  const area = new Float64Array(t.faceCount);
  for (let L = 0; L < t.loopCount; L++) area[t.loopFace[L]] += rawLoopArea(t, L);
  for (let f = 0; f < t.faceCount; f++) expect(area[f], `face ${f} area`).toBeCloseTo(t.faceArea[f], 6);
  // 2. every chain is walked once per drawable side
  let expected = 0;
  for (let c = 0; c < t.chainCount; c++) {
    if (t.chainLeft[c] >= 0) expected++;
    if (t.chainRight[c] >= 0) expected++;
    expect(t.chainLeft[c]).not.toBe(t.chainRight[c]);
  }
  expect(t.loopHalves.length).toBe(expected);
  // 3. chains end at integer corner vertices inside the grid
  const W1 = w + 1;
  for (let i = 0; i < t.pts.length; i++) {
    const x = t.pts[i] % W1;
    const y = (t.pts[i] - x) / W1;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(w);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(h);
  }
  return t;
}

describe("topology", () => {
  it("handles a single rectangle", () => {
    const labels = new Uint8Array(6 * 5).fill(0);
    const t = checkInvariants(labels, 6, 5);
    expect(t.faceCount).toBe(1);
    expect(t.chainCount).toBe(1);
    expect(t.loopCount).toBe(1);
  });

  it("handles holes and nesting", () => {
    const w = 20;
    const h = 20;
    const labels = new Uint8Array(w * h).fill(0);
    for (let y = 3; y < 17; y++) for (let x = 3; x < 17; x++) labels[y * w + x] = 1;
    for (let y = 6; y < 14; y++) for (let x = 6; x < 14; x++) labels[y * w + x] = 2;
    for (let y = 9; y < 11; y++) for (let x = 9; x < 11; x++) labels[y * w + x] = 0;
    const t = checkInvariants(labels, w, h);
    expect(t.faceCount).toBe(4);
    // faces with a hole have two loops (outer + hole)
    const loops = new Int32Array(t.faceCount);
    for (let L = 0; L < t.loopCount; L++) loops[t.loopFace[L]]++;
    // background (picture border + hole), the square (+ hole), the inner square (+ hole), the 2×2 centre
    expect(Array.from(loops).sort()).toEqual([1, 2, 2, 2]);
  });

  it("handles transparency (void) as a drawable-nothing region", () => {
    const w = 12;
    const h = 12;
    const labels = new Uint8Array(w * h).fill(VOID);
    for (let y = 2; y < 9; y++) for (let x = 2; x < 9; x++) labels[y * w + x] = 0;
    labels[5 * w + 5] = VOID; // a see-through hole
    checkInvariants(labels, w, h);
  });

  it("survives checkerboards, where four regions meet at one corner", () => {
    const w = 6;
    const h = 6;
    const labels = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) labels[y * w + x] = (x + y) & 1;
    const t = checkInvariants(labels, w, h);
    expect(t.faceCount).toBe(36);
  });

  it("holds the invariants on 400 random label maps", () => {
    const r = rand(99);
    for (let trial = 0; trial < 400; trial++) {
      const w = 1 + Math.floor(r() * 14);
      const h = 1 + Math.floor(r() * 14);
      const k = 1 + Math.floor(r() * 4);
      const voidP = r() < 0.4 ? 0.25 : 0;
      const labels = new Uint8Array(w * h);
      // blocky noise so that both large faces and 1-pixel faces occur
      const block = 1 + Math.floor(r() * 3);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const seed = rand((Math.floor(x / block) * 73856093) ^ (Math.floor(y / block) * 19349663) ^ trial)();
          labels[y * w + x] = seed < voidP ? VOID : Math.floor(rand(trial * 7919 + x * 31 + y * 17)() * k);
        }
      }
      checkInvariants(labels, w, h);
    }
  });
});

// ---------------------------------------------------------------------------
// Curve fitting
// ---------------------------------------------------------------------------

const PARAMS: CurveParams = { sigma: 1.6, tolerance: 0.6, cornerAngle: (75 * Math.PI) / 180, cornerSigma: 1.8, cornerWindow: 5, shapes: false, extent: 400 };

function discLabels(w: number, h: number, cx: number, cy: number, r: number) {
  const l = new Uint8Array(w * h).fill(VOID);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) l[y * w + x] = 0;
  return l;
}

function sample(c: { x0: number; y0: number; segs: Seg[] }, per = 20): [number, number][] {
  const pts: [number, number][] = [[c.x0, c.y0]];
  let px = c.x0;
  let py = c.y0;
  for (const s of c.segs) {
    if (s.t === 0) {
      for (let i = 1; i <= per; i++) pts.push([px + ((s.x - px) * i) / per, py + ((s.y - py) * i) / per]);
    } else if (s.t === 1) {
      for (let i = 1; i <= per; i++) {
        const t = i / per;
        const m = 1 - t;
        pts.push([m * m * m * px + 3 * m * m * t * s.x1 + 3 * m * t * t * s.x2 + t * t * t * s.x, m * m * m * py + 3 * m * m * t * s.y1 + 3 * m * t * t * s.y2 + t * t * t * s.y]);
      }
    } else {
      // arc: recover the centre from the end points and radius
      const dx = s.x - px;
      const dy = s.y - py;
      const d = Math.hypot(dx, dy);
      const hgt = Math.sqrt(Math.max(0, s.r * s.r - (d / 2) ** 2));
      const sign = s.large === s.sweep ? -1 : 1;
      const cx = (px + s.x) / 2 + (sign * hgt * dy) / d;
      const cy = (py + s.y) / 2 - (sign * hgt * dx) / d;
      const a0 = Math.atan2(py - cy, px - cx);
      let a1 = Math.atan2(s.y - cy, s.x - cx);
      if (s.sweep === 1 && a1 < a0) a1 += 2 * Math.PI;
      if (s.sweep === 0 && a1 > a0) a1 -= 2 * Math.PI;
      for (let i = 1; i <= per; i++) {
        const a = a0 + ((a1 - a0) * i) / per;
        pts.push([cx + s.r * Math.cos(a), cy + s.r * Math.sin(a)]);
      }
    }
    px = s.x;
    py = s.y;
  }
  return pts;
}

describe("curves", () => {
  it("smoothing does not shrink a circle (twicing)", () => {
    const n = 200;
    const R = 40;
    const x = new Float64Array(n);
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      // pixel staircase: quantise to integers
      x[i] = Math.round(R * Math.cos((2 * Math.PI * i) / n));
      y[i] = Math.round(R * Math.sin((2 * Math.PI * i) / n));
    }
    const [sx, sy] = smoothSeries(x, y, n, 3, true);
    let meanR = 0;
    let dev = 0;
    for (let i = 0; i < n; i++) meanR += Math.hypot(sx[i], sy[i]);
    meanR /= n;
    for (let i = 0; i < n; i++) dev = Math.max(dev, Math.abs(Math.hypot(sx[i], sy[i]) - meanR));
    expect(meanR).toBeGreaterThan(R - 0.3);
    expect(meanR).toBeLessThan(R + 0.3);
    expect(dev).toBeLessThan(0.45);
  });

  it("fits a rasterised disc with a handful of curves that stay within a pixel of the circle", () => {
    const t = buildTopology(discLabels(120, 120, 60, 60, 40), 120, 120);
    const curves = fitAllChains(t, PARAMS);
    expect(curves.length).toBe(1);
    const c = curves[0];
    expect(c.segs.length).toBeLessThanOrEqual(10);
    let worst = 0;
    for (const [px, py] of sample(c)) worst = Math.max(worst, Math.abs(Math.hypot(px - 60, py - 60) - 40));
    expect(worst).toBeLessThan(0.9);
  });

  it("recognises a circle as true arcs of the right radius when shape fitting is on", () => {
    const t = buildTopology(discLabels(120, 120, 60, 60, 40), 120, 120);
    const c = fitAllChains(t, { ...PARAMS, shapes: true })[0];
    // a whole circle is exactly two half-circle arcs of the right radius — not a chain of look-alike curves
    expect(c.segs.length).toBe(2);
    for (const a of c.segs) {
      expect(a.t).toBe(2);
      if (a.t === 2) expect(Math.abs(a.r - 40)).toBeLessThan(0.6);
    }
    let worst = 0;
    for (const [px, py] of sample(c)) worst = Math.max(worst, Math.abs(Math.hypot(px - 60, py - 60) - 40));
    expect(worst).toBeLessThan(0.9);
  });

  it("recognises an ellipse as two elliptical arcs", () => {
    const w = 200;
    const h = 140;
    const l = new Uint8Array(w * h).fill(VOID);
    const phi = 0.5;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - 100;
        const dy = y + 0.5 - 70;
        const u = dx * Math.cos(phi) + dy * Math.sin(phi);
        const v = -dx * Math.sin(phi) + dy * Math.cos(phi);
        if ((u / 80) ** 2 + (v / 40) ** 2 <= 1) l[y * w + x] = 0;
      }
    }
    const c = fitAllChains(buildTopology(l, w, h), { ...PARAMS, shapes: true })[0];
    expect(c.segs.length).toBe(2);
    const a = c.segs[0];
    expect(a.t).toBe(2);
    if (a.t === 2) {
      expect(Math.abs(a.r - 80)).toBeLessThan(1);
      expect(Math.abs((a.ry ?? 0) - 40)).toBeLessThan(1);
    }
  });

  it("keeps the corners of a rectangle sharp and its sides straight", () => {
    const w = 100;
    const h = 80;
    const l = new Uint8Array(w * h).fill(VOID);
    for (let y = 20; y < 60; y++) for (let x = 15; x < 85; x++) l[y * w + x] = 0;
    const t = buildTopology(l, w, h);
    const c = fitAllChains(t, PARAMS)[0];
    expect(c.segs.every((s) => s.t === 0)).toBe(true);
    expect(c.segs.length).toBe(4);
    const pts = sample(c, 1);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    expect(Math.min(...xs)).toBeCloseTo(15, 0);
    expect(Math.max(...xs)).toBeCloseTo(85, 0);
    expect(Math.min(...ys)).toBeCloseTo(20, 0);
    expect(Math.max(...ys)).toBeCloseTo(60, 0);
  });

  it("turns a diagonal staircase into one straight segment", () => {
    const n = 60;
    const x = new Float64Array(n * 2 + 1);
    const y = new Float64Array(n * 2 + 1);
    for (let i = 0; i < n; i++) {
      x[i * 2 + 1] = i + 1;
      y[i * 2 + 1] = i;
      x[i * 2 + 2] = i + 1;
      y[i * 2 + 2] = i + 1;
    }
    const c = fitChain(x, y, n * 2 + 1, false, PARAMS);
    expect(c.segs.length).toBeLessThanOrEqual(3);
    const end = c.segs[c.segs.length - 1];
    expect(end.x).toBeCloseTo(n, 6);
    expect(end.y).toBeCloseTo(n, 6);
  });

  it("is deterministic and finite", () => {
    const l = discLabels(90, 90, 45, 45, 30);
    const t = buildTopology(l, 90, 90);
    const a = JSON.stringify(fitAllChains(t, PARAMS));
    const b = JSON.stringify(fitAllChains(t, PARAMS));
    expect(a).toBe(b);
    expect(a).not.toMatch(/NaN|null|Infinity/);
  });
});

// ---------------------------------------------------------------------------
// SVG writer
// ---------------------------------------------------------------------------

/** Pulls every number pair out of path data, in order (enough for equality checks of shared boundaries). */
function nums(d: string): number[] {
  return (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
}

describe("svg", () => {
  const w = 60;
  const h = 40;
  const labels = new Uint8Array(w * h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 30; x < w; x++) labels[y * w + x] = 1;
  for (let y = 10; y < 30; y++) for (let x = 20; x < 40; x++) labels[y * w + x] = 2;
  const pal = paletteFromRgb([
    [255, 0, 0],
    [0, 0, 255],
    [255, 255, 0],
  ]);
  const t = buildTopology(labels, w, h);
  const curves = fitAllChains(t, PARAMS);
  const out = writeSvg(t, curves, { map: { ax: 1, bx: 0, ay: 1, by: 0 }, palette: pal, gapWidth: 1 });

  it("groups shapes by colour, largest first, with a seam layer underneath", () => {
    expect(out.palette).toEqual(["#FF0000", "#0000FF", "#FFFF00"]);
    expect(out.inner.startsWith('<g id="seams"')).toBe(true);
    expect(out.inner).toMatch(/<g id="c1-ff0000" fill="#ff0000" fill-rule="evenodd">/);
    expect(out.shapes).toBe(3);
    expect(out.colors).toBe(3);
  });

  it("shares exactly the same numbers along a common boundary", () => {
    const paths = [...out.inner.matchAll(/<g id="c\d-[0-9a-f]+"[^>]*>(<path d="[^"]+"\/>)+<\/g>/g)].map((m) => m[0]);
    const red = nums(/<path d="([^"]+)"/.exec(paths[0])![1]);
    const blue = nums(/<path d="([^"]+)"/.exec(paths[1])![1]);
    // the vertical boundary x=30 between red and blue: both outlines contain it
    const redHas = red.filter((v) => v === 30).length;
    const blueHas = blue.filter((v) => v === 30).length;
    expect(redHas).toBeGreaterThan(0);
    expect(blueHas).toBeGreaterThan(0);
  });

  it("writes well-formed numbers only", () => {
    expect(out.inner).not.toMatch(/NaN|undefined|Infinity/);
    expect(out.inner).not.toMatch(/\d\.\d{3}/); // at most two decimals
  });

  it("renders without hairline gaps between neighbours", () => {
    const svg = wrapSvg(out.inner, w, h);
    const img = renderSvg(svg, w * 5); // 5× supersampled: seams between shapes would show as see-through pixels
    let see = 0;
    for (let i = 0; i < img.width * img.height; i++) if (img.data[i * 4 + 3] < 250) see++;
    expect(see).toBe(0);
  });

  it("maps working coordinates onto native pixels", () => {
    const scaled = writeSvg(t, curves, { map: { ax: 2, bx: 1, ay: 2, by: 1 }, palette: pal, gapWidth: 0 });
    expect(scaled.inner).not.toContain('id="seams"');
    const a = nums(/<path d="([^"]+)"/.exec(out.inner.slice(out.inner.indexOf('id="c1-')))![1]);
    const b = nums(/<path d="([^"]+)"/.exec(scaled.inner)![1]);
    expect(b[0]).toBeCloseTo(a[0] * 2 + 1, 1);
  });
});
