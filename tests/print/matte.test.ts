import { describe, expect, it } from "vitest";
import { HINT_ERASE, HINT_KEEP, removeFlatBackground } from "@/lib/print/matte";
import { analyzeAlpha } from "@/lib/print/alpha";
import { addNoise, jpegLike, renderSvg, type Rgba } from "../vector/harness";
import { characterArt, circleArt, ringArt, squareArt, starArt } from "./fixtures";

type RGB = [number, number, number];

/** Straight-alpha picture composited over a solid colour: what a JPEG of the artwork on that backdrop looks like. */
function over(art: Rgba, bg: RGB | ((x: number, y: number) => RGB)): Rgba {
  const out = new Uint8ClampedArray(art.data.length);
  for (let y = 0; y < art.height; y++) {
    for (let x = 0; x < art.width; x++) {
      const i = (y * art.width + x) * 4;
      const a = art.data[i + 3] / 255;
      const b = typeof bg === "function" ? bg(x, y) : bg;
      for (let c = 0; c < 3; c++) out[i + c] = Math.round(art.data[i + c] * a + b[c] * (1 - a));
      out[i + 3] = 255;
    }
  }
  return { width: art.width, height: art.height, data: out };
}

type Pix = { width: number; height: number; data: ArrayLike<number> };

function iou(truth: Pix, test: Pix): number {
  let inter = 0;
  let union = 0;
  for (let i = 3; i < truth.data.length; i += 4) {
    const t = truth.data[i] >= 128;
    const r = test.data[i] >= 128;
    if (t && r) inter++;
    if (t || r) union++;
  }
  return union ? inter / union : 1;
}

/** How different two cut-outs look when laid over the same colour, on the pixels around the edge. */
function edgeError(truth: Pix, test: Pix, bg: RGB): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < truth.data.length; i += 4) {
    const ta = truth.data[i + 3];
    const ra = test.data[i + 3];
    if (!((ta > 0 && ta < 255) || (ra > 0 && ra < 255))) continue;
    for (let c = 0; c < 3; c++) {
      const t = (truth.data[i + c] * ta + bg[c] * (255 - ta)) / 255;
      const r = (test.data[i + c] * ra + bg[c] * (255 - ra)) / 255;
      sum += Math.abs(t - r);
    }
    count += 3;
  }
  return count ? sum / count : 0;
}

describe("background removal", () => {
  it("cuts a character out of a white JPEG-like backdrop, matching the true silhouette", () => {
    const truth = characterArt(700);
    const photo = jpegLike(over(truth, [255, 255, 255]), 75);
    const res = removeFlatBackground(photo);
    expect(res.recommendation).toBe("good");
    expect(res.uniformity).toBeGreaterThan(0.95);
    expect(iou(truth, res.raster)).toBeGreaterThan(0.97);
    // the enclosed white eyes are part of the artwork, not backdrop
    const eye = (Math.round(0.44 * 700) + Math.round(0.29 * 700) * 700) * 4;
    expect(res.raster.data[eye + 3]).toBe(255);
    expect(res.raster.data[eye]).toBeGreaterThan(200);
    // the corners are gone
    expect(res.raster.data[3]).toBe(0);
    expect(analyzeAlpha(res.raster).verdict).toBe("cutout");
  });

  it("leaves no white halo: over black, the cut-out looks like the true artwork over black", () => {
    const truth = characterArt(700);
    const photo = jpegLike(over(truth, [255, 255, 255]), 80);
    const res = removeFlatBackground(photo);
    expect(edgeError(truth, res.raster, [0, 0, 0])).toBeLessThan(9);
    // a hard mask with no decontamination would leave a visible light rim: make sure the soft edge is what fixes it
    const hard = removeFlatBackground(photo, { softEdge: false });
    expect(edgeError(truth, res.raster, [0, 0, 0])).toBeLessThan(edgeError(truth, hard.raster, [0, 0, 0]));
  });

  it("works on a coloured backdrop and on a smooth gradient", () => {
    const truth = starArt(600);
    const teal = removeFlatBackground(jpegLike(over(truth, [40, 160, 170]), 80));
    expect(teal.recommendation).toBe("good");
    expect(iou(truth, teal.raster)).toBeGreaterThan(0.97);
    const gradient = over(truth, (x, y) => {
      const t = y / 600;
      return [Math.round(250 - 40 * t), Math.round(246 - 36 * t), Math.round(240 - 30 * t)];
    });
    const g = removeFlatBackground(jpegLike(gradient, 85));
    expect(iou(truth, g.raster)).toBeGreaterThan(0.95);
  });

  it("finds the artwork's soft edge: partially covered pixels get partial alpha", () => {
    const truth = circleArt(600);
    const res = removeFlatBackground(over(truth, [255, 255, 255]));
    let partial = 0;
    for (let i = 3; i < res.raster.data.length; i += 4) if (res.raster.data[i] > 10 && res.raster.data[i] < 245) partial++;
    expect(partial).toBeGreaterThan(500); // an anti-aliased circle of radius 240 px has ~1500 edge pixels
    expect(edgeError(truth, res.raster, [20, 20, 20])).toBeLessThan(6);
  });

  it("does not pretend: a busy backdrop gets a low-confidence verdict and nothing is removed", () => {
    const w = 400;
    const noise = new Uint8ClampedArray(w * w * 4);
    let seed = 7;
    for (let i = 0; i < w * w; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      noise[i * 4] = seed & 255;
      noise[i * 4 + 1] = (seed >> 8) & 255;
      noise[i * 4 + 2] = (seed >> 16) & 255;
      noise[i * 4 + 3] = 255;
    }
    const res = removeFlatBackground({ width: w, height: w, data: noise });
    expect(res.recommendation).toBe("complex");
    expect(res.removedFraction).toBeLessThan(0.05);
    expect(res.notes.join(" ")).toMatch(/do not share one background colour|Only \d+%/);
  });

  it("warns when the artwork is the same colour as its backdrop", () => {
    const res = removeFlatBackground(over(squareArt(300), [40, 100, 215])); // a blue square on blue: nothing to find
    expect(res.removedFraction).toBeGreaterThan(0.9);
    expect(res.recommendation).not.toBe("good");
    expect(res.notes.join(" ")).toMatch(/whole picture|close to the background/);
  });

  it("drops stray specks on the backdrop and keeps the real artwork", () => {
    const truth = circleArt(500);
    const photo = over(truth, [255, 255, 255]);
    // three dirt specks on the backdrop
    for (const [sx, sy] of [[20, 20], [470, 40], [40, 470]]) {
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
        const i = ((sy + y) * 500 + sx + x) * 4;
        photo.data[i] = photo.data[i + 1] = photo.data[i + 2] = 90;
      }
    }
    const res = removeFlatBackground(photo);
    for (const [sx, sy] of [[20, 20], [470, 40], [40, 470]]) expect(res.raster.data[((sy + 1) * 500 + sx + 1) * 4 + 3]).toBe(0);
    expect(iou(truth, res.raster)).toBeGreaterThan(0.98);
  });

  it("keeps an enclosed backdrop-coloured hole until the administrator erases it, then removes all of it", () => {
    const truth = ringArt(500);
    const photo = over(truth, [255, 255, 255]);
    const auto = removeFlatBackground(photo);
    const centre = (250 * 500 + 250) * 4;
    expect(auto.raster.data[centre + 3]).toBe(255); // the hole is white, enclosed: left alone
    const hints = new Uint8Array(500 * 500);
    for (let y = 245; y < 255; y++) for (let x = 245; x < 255; x++) hints[y * 500 + x] = HINT_ERASE;
    const fixed = removeFlatBackground(photo, { hints });
    expect(fixed.raster.data[centre + 3]).toBe(0);
    // the whole hole went (not just the brushed patch), and the ring itself is intact
    expect(fixed.raster.data[((250 * 500) + 200) * 4 + 3]).toBe(0);
    expect(iou(truth, fixed.raster)).toBeGreaterThan(0.97);
  });

  it("keeps what the administrator paints as 'keep', even when it looks like backdrop", () => {
    // a dark outlined shape with a gap in the outline and white fill: the fill leaks out through the gap
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500"><rect width="500" height="500" fill="#fff"/><path d="M130 250 A120 120 0 1 1 135 290" fill="#fff" stroke="#222" stroke-width="14" stroke-linecap="butt"/></svg>`;
    const photo = renderSvg(svg, 500);
    const leaky = removeFlatBackground(photo);
    const inside = (250 * 500 + 250) * 4;
    expect(leaky.raster.data[inside + 3]).toBe(0); // the white fill was taken for backdrop
    const hints = new Uint8Array(500 * 500);
    for (let y = 200; y < 300; y++) for (let x = 200; x < 300; x++) hints[y * 500 + x] = HINT_KEEP;
    const kept = removeFlatBackground(photo, { hints });
    expect(kept.raster.data[inside + 3]).toBe(255);
  });

  it("respects the tolerance control", () => {
    // a noisy mid-grey backdrop (about ΔE 5 of grain): a strict tolerance cannot find a connected backdrop, the default can
    const truth = circleArt(400);
    const noisy = addNoise(over(truth, [235, 235, 235]), 14, 11);
    const strict = removeFlatBackground(noisy, { tolerance: 1.5, gradientTolerance: 1.5 });
    const normal = removeFlatBackground(noisy);
    expect(strict.removedFraction).toBeLessThan(0.3);
    expect(normal.removedFraction).toBeGreaterThan(0.4);
    expect(iou(truth, normal.raster)).toBeGreaterThan(0.9);
  });

  it("keeps whatever transparency the file already had", () => {
    const art = circleArt(300); // already a cut-out
    const res = removeFlatBackground(art);
    expect(iou(art, res.raster)).toBeGreaterThan(0.99);
    expect(res.raster.data[3]).toBe(0);
  });

  it("is deterministic", () => {
    const photo = jpegLike(over(characterArt(300), [255, 255, 255]), 70);
    const a = removeFlatBackground(photo);
    const b = removeFlatBackground(photo);
    expect(Buffer.from(a.raster.data).equals(Buffer.from(b.raster.data))).toBe(true);
  });
});
