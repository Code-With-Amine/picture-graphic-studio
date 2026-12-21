import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { grabCutBackground, type Cv } from "@/lib/print/grabcut";
import { composeMatte, DEFAULT_MATTE, HINT_ERASE, HINT_KEEP, removeFlatBackground } from "@/lib/print/matte";
import { renderSvg, type Rgba } from "../vector/harness";
import { characterArt } from "./fixtures";

let cv: Cv;

beforeAll(async () => {
  // require(), not import(): the module is itself a thenable, which makes an ES namespace object unawaitable
  const require = createRequire(import.meta.url);
  let lib = require("@techstark/opencv-js") as Cv & { then?: unknown; onRuntimeInitialized?: () => void };
  // Depending on the build, the module is a thenable that resolves once its WASM runtime is up, or the module itself
  if (typeof lib.then === "function") lib = (await (lib as unknown as Promise<Cv>)) as typeof lib;
  else if (!("Mat" in lib)) await new Promise<void>((res) => (lib.onRuntimeInitialized = () => res()));
  cv = lib;
}, 60000);

/** The artwork over a busy, multi-coloured backdrop: stripes, a gradient and grain. */
function onBusyBackdrop(art: Rgba, amp = 30): Rgba {
  const { width: w, height: h } = art;
  const out = new Uint8ClampedArray(art.data.length);
  let seed = 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >> 16) & 31) - 16;
      const stripe = Math.floor((x + y * 0.6) / 28) % 2 ? amp : -amp;
      const bg = [90 + (x / w) * 120 + stripe + grain, 170 - (y / h) * 70 + stripe * 0.5 + grain, 80 + stripe + grain];
      const i = (y * w + x) * 4;
      const a = art.data[i + 3] / 255;
      for (let c = 0; c < 3; c++) out[i + c] = art.data[i + c] * a + bg[c] * (1 - a);
      out[i + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function iou(truth: Rgba, bgMask: Uint8Array): number {
  let inter = 0;
  let union = 0;
  for (let i = 0; i < bgMask.length; i++) {
    const t = truth.data[i * 4 + 3] >= 128;
    const r = !bgMask[i];
    if (t && r) inter++;
    if (t || r) union++;
  }
  return inter / union;
}

/** A five-pointed star in any colour (the shared fixture is gold, which is too close to this backdrop to be a fair test). */
const starPoints = (r1 = 470, r2 = 190) => Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 === 0 ? r1 : r2;
  const a = ((-90 + i * 36) * Math.PI) / 180;
  return [500 + r * Math.cos(a), 500 + r * Math.sin(a)] as const;
});
const star = (color: string, px: number) =>
  renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000"><polygon points="${starPoints().map((p) => p.join(",")).join(" ")}" fill="${color}"/></svg>`, px);

function paintLine(hints: Uint8Array, w: number, x0: number, y0: number, x1: number, y1: number, value: number, radius = 6) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let s = 0; s <= steps; s++) {
    const cx = x0 + ((x1 - x0) * s) / steps;
    const cy = y0 + ((y1 - y0) * s) / steps;
    for (let y = Math.floor(cy - radius); y <= cy + radius; y++) for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
      if (x >= 0 && y >= 0 && x < w && y < w && Math.hypot(x - cx, y - cy) <= radius) hints[y * w + x] = value;
    }
  }
}

describe("smart cut-out (GrabCut)", () => {
  it("separates a character from a stripy, noisy backdrop where the flat method gives up", () => {
    const truth = characterArt(500);
    const photo = onBusyBackdrop(truth);
    const flat = removeFlatBackground(photo);
    expect(flat.recommendation).toBe("complex");
    const t0 = performance.now();
    const res = grabCutBackground(cv, photo, { maxSide: 400, iterations: 5 });
    const ms = performance.now() - t0;
    expect(res.workingSize.width).toBeLessThanOrEqual(400);
    expect(iou(truth, res.backgroundMask)).toBeGreaterThan(0.9);
    expect(ms).toBeLessThan(15000);
    const cut = composeMatte(photo, res.backgroundMask, [], { ...DEFAULT_MATTE, minSpeckPx: 40 }).raster;
    expect(cut.data[3]).toBe(0); // corner gone
    expect(cut.data[(250 * 500 + 250) * 4 + 3]).toBe(255); // body kept
  }, 60000);

  it("cuts out a well-separated subject almost perfectly", () => {
    const truth = star("#2f4ba8", 400);
    const res = grabCutBackground(cv, onBusyBackdrop(truth), { maxSide: 400, iterations: 5 });
    expect(iou(truth, res.backgroundMask)).toBeGreaterThan(0.97);
  }, 60000);

  it("obeys keep and erase strokes exactly, and they rescue a subject whose colours match the backdrop", () => {
    const truth = star("#e8b923", 400); // gold on a yellow-green backdrop: hard for any colour model
    const photo = onBusyBackdrop(truth);
    const hints = new Uint8Array(400 * 400);
    // keep: a stroke from the centre out along every arm; erase: the four corners and the gaps between arms
    for (const [px, py] of starPoints()) {
      if (Math.hypot(px - 500, py - 500) > 300) paintLine(hints, 400, 200, 200, (px / 1000) * 400 * 0.9 + 20, (py / 1000) * 400 * 0.9 + 20, HINT_KEEP, 5);
    }
    for (const [x, y] of [[10, 10], [380, 10], [10, 380], [380, 380], [200, 8], [200, 392], [8, 200], [392, 200]]) paintLine(hints, 400, x, y, x + 8, y + 8, HINT_ERASE, 6);
    const res = grabCutBackground(cv, photo, { maxSide: 400, iterations: 5, hints });
    expect(res.backgroundMask[200 * 400 + 200]).toBe(0);
    expect(res.backgroundMask[10 * 400 + 10]).toBe(1);
    expect(iou(truth, res.backgroundMask)).toBeGreaterThan(0.88);
  }, 60000);

  it("can start from a rough guess of the backdrop and tighten it", () => {
    const truth = star("#2f4ba8", 300);
    const photo = onBusyBackdrop(truth);
    // the guess: the true silhouette grown by 12 px, i.e. a loose outline around the subject
    const inside = new Uint8Array(300 * 300);
    for (let i = 0; i < 300 * 300; i++) inside[i] = truth.data[i * 4 + 3] >= 128 ? 1 : 0;
    const guess = new Uint8Array(300 * 300).fill(1);
    for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) {
      if (!inside[y * 300 + x]) continue;
      for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (dx * dx + dy * dy <= 144 && xx >= 0 && yy >= 0 && xx < 300 && yy < 300) guess[yy * 300 + xx] = 0;
      }
    }
    const loose = iou(truth, guess);
    const res = grabCutBackground(cv, photo, { maxSide: 300, iterations: 4, initialBackground: guess });
    expect(iou(truth, res.backgroundMask)).toBeGreaterThan(0.97);
    expect(iou(truth, res.backgroundMask)).toBeGreaterThan(loose + 0.05);
  }, 60000);

  it("gives the same cut-out every time for the same picture and seed", () => {
    const photo = onBusyBackdrop(star("#2f4ba8", 300));
    const a = grabCutBackground(cv, photo, { maxSide: 300, iterations: 3 });
    const b = grabCutBackground(cv, photo, { maxSide: 300, iterations: 3 });
    expect(Buffer.from(a.backgroundMask).equals(Buffer.from(b.backgroundMask))).toBe(true);
  }, 60000);

  it("agrees with the flat method on a flat picture, as a sanity check of the whole chain", () => {
    const truth = star("#2f4ba8", 300);
    const out = new Uint8ClampedArray(truth.data.length);
    for (let i = 0; i < truth.data.length; i += 4) {
      const a = truth.data[i + 3] / 255;
      for (let c = 0; c < 3; c++) out[i + c] = truth.data[i + c] * a + 255 * (1 - a);
      out[i + 3] = 255;
    }
    const flat = { width: 300, height: 300, data: out };
    const g = grabCutBackground(cv, flat, { maxSide: 300, iterations: 3 });
    expect(iou(truth, g.backgroundMask)).toBeGreaterThan(0.95);
    const f = removeFlatBackground(flat);
    expect(f.recommendation).toBe("good");
  }, 60000);
});
