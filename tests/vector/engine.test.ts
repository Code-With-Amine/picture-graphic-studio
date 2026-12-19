import { describe, expect, it } from "vitest";
import { createEngineCache, runStudioEngine } from "@/lib/vector/engine";
import { BASE_SETTINGS, PRESETS, sanitizeSettings } from "@/lib/vector/presets";
import { CancelledError, type VectorSettings } from "@/lib/vector/types";
import { analyzeImage } from "@/lib/vector/analyze";
import { FIXTURES, addNoise, fixtureInput, renderSvg, runFixture, toBase, wrapSvg, type Fixture, type Rgba } from "./harness";

const fx = (id: string, size?: number): Fixture => {
  const f = FIXTURES.find((x) => x.id === id)!;
  return size ? { ...f, size } : f;
};

describe("representative pictures", () => {
  it("logo: two colours, a handful of shapes, true circles, exact", async () => {
    const r = await runFixture(fx("logo"));
    expect(r.result.stats.colors).toBe(2);
    expect(r.result.stats.shapes).toBeLessThanOrEqual(8);
    expect(r.result.stats.nodes).toBeLessThanOrEqual(60);
    expect(r.result.inner).toMatch(/A\d/); // arcs, not polylines
    expect(r.cmp.mismatch).toBeLessThan(0.015);
    expect(r.leak).toBeLessThan(0.0005);
  });

  it("flat illustration: its own colours, few shapes", async () => {
    const r = await runFixture(fx("flat"));
    expect(r.result.stats.colors).toBeGreaterThanOrEqual(8);
    expect(r.result.stats.colors).toBeLessThanOrEqual(11);
    expect(r.result.stats.shapes).toBeLessThanOrEqual(30);
    expect(r.cmp.mismatch).toBeLessThan(0.01);
    expect(r.leak).toBeLessThan(0.0005);
  });

  it("sticker: transparency preserved, nothing painted outside the artwork", async () => {
    const r = await runFixture(fx("sticker"));
    expect(r.cmp.alphaMismatch).toBeLessThan(0.01);
    expect(r.cmp.mismatch).toBeLessThan(0.01);
    expect(r.render.data[3]).toBe(0); // corner pixel is transparent
  });

  it("low-resolution input: edges stay clean", async () => {
    const r = await runFixture(fx("lowres"));
    expect(r.cmp.mismatch).toBeLessThan(0.03);
    expect(r.result.stats.upscale).toBeGreaterThan(1);
  });

  it("JPEG-damaged and noisy inputs still give the clean palette", async () => {
    const j = await runFixture(fx("flat-jpeg"));
    expect(j.result.stats.colors).toBeLessThanOrEqual(11);
    expect(j.cmp.mismatch).toBeLessThan(0.02);
    const n = await runFixture(fx("logo-noisy"));
    expect(n.result.stats.colors).toBe(2);
    expect(n.result.stats.shapes).toBeLessThanOrEqual(10);
    expect(n.cmp.mismatch).toBeLessThan(0.02);
  });

  it("sketch: the ink survives", async () => {
    const r = await runFixture(fx("sketch"));
    expect(r.analysis.suggestedPreset).toBe("sketch");
    expect(r.ink).toBeGreaterThan(0.8);
  });

  it("photo-like pictures become poster art that stays close to the original", async () => {
    for (const id of ["photo", "complex", "gradient"]) {
      const r = await runFixture(fx(id));
      expect(r.cmp.meanDE, id).toBeLessThan(4);
      expect(r.result.stats.shapes, id).toBeLessThan(400);
    }
  });
});

/** A pixel-art disc with a bar across it, every pixel enlarged k × k (what a screenshot of a tiny logo looks like). */
function pixelDisc(n = 48, k = 10): Rgba {
  const W = n * k;
  const data = new Uint8ClampedArray(W * W * 4);
  const c0 = n / 2;
  const R = n * 0.47;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const inDisc = Math.hypot(x + 0.5 - c0, y + 0.5 - c0) <= R;
      const bar = inDisc && y >= 20 && y <= 23 && x >= 10 && x <= 38;
      const c = bar ? [217, 185, 120] : inDisc ? [23, 25, 30] : [245, 241, 232];
      for (let j = 0; j < k; j++) {
        for (let i = 0; i < k; i++) {
          const q = ((y * k + j) * W + x * k + i) * 4;
          data[q] = c[0];
          data[q + 1] = c[1];
          data[q + 2] = c[2];
          data[q + 3] = 255;
        }
      }
    }
  }
  return { width: W, height: W, data };
}

describe("pixel art", () => {
  it("an enlarged pixel-art disc becomes a true circle, not a lumpy blob", async () => {
    const base = toBase(pixelDisc());
    const analysis = analyzeImage(base);
    expect(analysis.blockSize).toBe(10);
    const r = await runStudioEngine(base, PRESETS[analysis.suggestedPreset].settings, { analysis });
    // the outline of the disc is exactly two arcs of one radius…
    const m = /M[\d.]+ [\d.]+A([\d.]+) \1 0 0 [01] [\d.]+ [\d.]+ \1 \1 0 0 [01] [\d.]+ [\d.]+"/.exec(r.inner);
    expect(m, r.inner).not.toBeNull();
    // …whose radius is the disc's real one (0.47 × 480), to within a fifth of one source pixel
    expect(Math.abs(Number(m![1]) - 0.47 * 480)).toBeLessThan(2);
    // and the bar is a plain rectangle
    expect(r.stats.shapes).toBe(3);
    expect(r.stats.nodes).toBeLessThanOrEqual(12);
  });
});

describe("engine behaviour", () => {
  it("is deterministic", async () => {
    const a = await runFixture(fx("flat", 400));
    const b = await runFixture(fx("flat", 400));
    expect(a.result.inner).toBe(b.result.inner);
  });

  it("re-fits curves without redoing colour work when only geometry changes", async () => {
    const f = fx("flat", 400);
    const base = toBase(fixtureInput(f));
    const cache = createEngineCache();
    const s = PRESETS.flat.settings;
    const first = await runStudioEngine(base, s, { cache });
    expect(first.stats.stages.colors).toBeGreaterThan(0);
    const second = await runStudioEngine(base, { ...s, smoothness: 90 }, { cache });
    expect(second.stats.stages.colors).toBeUndefined();
    expect(second.stats.stages.topology).toBeUndefined();
    expect(second.stats.stages.prepare).toBeUndefined();
    expect(second.stats.stages.curves).toBeGreaterThan(0);
    expect(second.inner).not.toBe(first.inner);
    // a new palette keeps the prepared pixels but redoes colours
    const third = await runStudioEngine(base, { ...s, maxColors: 4 }, { cache });
    expect(third.stats.stages.prepare).toBeUndefined();
    expect(third.stats.stages.colors).toBeGreaterThan(0);
    // and a cached run gives exactly what a cold run gives
    const cold = await runStudioEngine(base, { ...s, maxColors: 4 });
    expect(third.inner).toBe(cold.inner);
  });

  it("can be cancelled between stages", async () => {
    const base = toBase(fixtureInput(fx("flat", 300)));
    let calls = 0;
    await expect(
      runStudioEngine(base, BASE_SETTINGS, {
        hooks: {
          checkpoint: async () => {
            if (++calls === 3) throw new CancelledError();
          },
        },
      }),
    ).rejects.toBeInstanceOf(CancelledError);
  });

  it("reports each stage as it starts", async () => {
    const base = toBase(fixtureInput(fx("flat", 300)));
    const seen: string[] = [];
    await runStudioEngine(base, BASE_SETTINGS, { hooks: { onStage: (s) => seen.push(s) } });
    expect(seen).toEqual(expect.arrayContaining(["analyze", "prepare", "colors", "segment", "clean", "topology", "curves", "svg"]));
  });

  it("sanitises hostile settings instead of crashing", async () => {
    const base = toBase(fixtureInput(fx("logo", 200)));
    const nasty = { ...BASE_SETTINGS, maxColors: NaN, smoothness: 1e9, simplify: -50, customPalette: ["red", "#12", "#00ff00"], colorMode: "custom" as const };
    const r = await runStudioEngine(base, nasty as VectorSettings);
    expect(r.settings.maxColors).toBe(2);
    expect(r.settings.smoothness).toBe(100);
    expect(r.settings.customPalette).toEqual(["#00ff00"]);
    expect(r.inner.length).toBeGreaterThan(0);
  });

  it("handles degenerate pictures", async () => {
    for (const [w, h, rgba] of [
      [1, 1, [10, 20, 30, 255]],
      [3, 2, [0, 0, 0, 0]],
      [64, 1, [255, 255, 255, 255]],
      [1, 64, [255, 0, 0, 255]],
    ] as [number, number, number[]][]) {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
      const r = await runStudioEngine({ width: w, height: h, data, nativeWidth: w, nativeHeight: h }, BASE_SETTINGS);
      expect(r.width).toBe(w);
      expect(r.height).toBe(h);
      expect(r.inner).not.toMatch(/NaN/);
    }
  });

  it("never emits geometry outside the picture", async () => {
    const r = await runFixture(fx("sticker", 400));
    const svg = wrapSvg(r.result.inner, r.result.width, r.result.height);
    const wide = svg.replace(/viewBox="0 0 (\d+) (\d+)"/, (_m, w, h) => `viewBox="-20 -20 ${+w + 40} ${+h + 40}"`);
    const img = renderSvg(wide, r.result.width + 40);
    // the 20-px margin around the picture must stay empty
    let painted = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if ((x < 18 || y < 18 || x >= img.width - 18 || y >= img.height - 18) && img.data[(y * img.width + x) * 4 + 3] > 8) painted++;
    expect(painted).toBe(0);
  });
});

describe("every control has a real effect", () => {
  /** Runs the engine twice, once with the control changed, and requires different output. */
  async function effect(id: string | Fixture, base: Partial<VectorSettings>, patch: Partial<VectorSettings>, size = 400) {
    const f = typeof id === "string" ? fx(id, size) : id;
    const input = toBase(fixtureInput(f));
    const s = sanitizeSettings({ ...PRESETS.flat.settings, ...base });
    const a = await runStudioEngine(input, s);
    const b = await runStudioEngine(input, { ...s, ...patch });
    return { a, b };
  }
  const differs = (r: { a: { inner: string }; b: { inner: string } }) => expect(r.a.inner).not.toBe(r.b.inner);

  it("colour mode / maximum colours / colour reduction", async () => {
    const m = await effect("flat-jpeg", { maxColors: 12 }, { maxColors: 3 });
    differs(m);
    expect(m.b.stats.colors).toBeLessThanOrEqual(3);
    expect(m.a.stats.colors).toBeGreaterThan(m.b.stats.colors);
    const red = await effect("complex", { maxColors: 24, colorReduction: 5 }, { colorReduction: 100 });
    differs(red);
    expect(red.a.stats.colors).toBeGreaterThan(red.b.stats.colors);
    const mode = await effect("complex", { colorMode: "auto", maxColors: 40, colorReduction: 50 }, { colorMode: "original" });
    differs(mode);
    expect(mode.b.stats.colors).toBeGreaterThan(mode.a.stats.colors);
    const custom = await effect("flat", {}, { colorMode: "custom", customPalette: ["#000000", "#ffffff", "#ff0000"] });
    differs(custom);
    expect(custom.b.palette.every((c) => ["#000000", "#FFFFFF", "#FF0000"].includes(c))).toBe(true);
  });

  it("detail level changes the working resolution", async () => {
    const r = await effect("complex", { detail: "high" }, { detail: "low" }, 900);
    differs(r);
    expect(r.a.stats.workingWidth).toBeGreaterThan(r.b.stats.workingWidth);
  });

  it("minimum region size and fine-detail protection", async () => {
    const small = await effect("sketch", { minRegion: 0, speckles: 0, fineDetail: 0 }, { minRegion: 100, speckles: 100 }, 500);
    differs(small);
    expect(small.a.stats.shapes).toBeGreaterThan(small.b.stats.shapes);
    // thin high-contrast marks survive clean-up better with fine detail on
    const hard = { ...PRESETS.sketch.settings, minRegion: 70, speckles: 70 };
    const noFine = await effect("sketch", { ...hard, fineDetail: 0 }, { fineDetail: 100 }, 500);
    differs(noFine);
    expect(noFine.b.stats.shapes).toBeGreaterThanOrEqual(noFine.a.stats.shapes);
  });

  it("smoothness, corners, simplification and shape fitting", async () => {
    differs(await effect("sketch", { smoothness: 0 }, { smoothness: 100 }, 500));
    const corners = await effect("logo", { corners: 100, shapeFitting: false }, { corners: 0 });
    differs(corners);
    const simp = await effect("complex", { simplify: 0 }, { simplify: 100 }, 600);
    differs(simp);
    expect(simp.a.stats.nodes).toBeGreaterThan(simp.b.stats.nodes);
    const shapes = await effect("logo", { shapeFitting: true }, { shapeFitting: false });
    differs(shapes);
    expect(shapes.a.inner).toMatch(/A\d/);
    expect(shapes.b.inner).not.toMatch(/A\d/);
  });

  it("noise reduction, speckle removal and even lighting", async () => {
    const dn = await effect("logo-noisy", { denoise: 0 }, { denoise: 100 });
    differs(dn);
    // heavy noise flips some pixels across the colour boundary, which leaves real specks to remove
    const grainy: Fixture = { ...fx("logo", 400), degrade: (i) => addNoise(i, 70, 4) };
    const sp = await effect(grainy, { speckles: 0, minRegion: 0, denoise: 0 }, { speckles: 100 });
    differs(sp);
    expect(sp.a.stats.shapes).toBeGreaterThan(sp.b.stats.shapes);
    const light = await effect("sketch", { evenLighting: false }, { evenLighting: true }, 500);
    differs(light);
  });

  it("gap filling adds or removes the seam layer", async () => {
    const g = await effect("flat", { gapFilling: 0 }, { gapFilling: 100 });
    differs(g);
    expect(g.a.inner).not.toContain('id="seams"');
    expect(g.b.inner).toContain('id="seams"');
    const wide = await effect("flat", { gapFilling: 20 }, { gapFilling: 100 });
    const w = (s: string) => +/stroke-width="([\d.]+)"/.exec(s)![1];
    expect(w(wide.b.inner)).toBeGreaterThan(w(wide.a.inner));
  });

  it("transparency and background removal", async () => {
    const t = await effect("sticker", { transparency: true }, { transparency: false });
    differs(t);
    const flat = renderSvg(wrapSvg(t.b.inner, t.b.width, t.b.height), t.b.width);
    expect(flat.data[3]).toBe(255); // flattened onto white: the corner is no longer transparent
    const bg = await effect("flat", { removeBackground: false }, { removeBackground: true });
    differs(bg);
    const cut = renderSvg(wrapSvg(bg.b.inner, bg.b.width, bg.b.height), bg.b.width);
    expect(cut.data[3]).toBe(0); // sky removed at the corner
    const kept = renderSvg(wrapSvg(bg.a.inner, bg.a.width, bg.a.height), bg.a.width);
    expect(kept.data[3]).toBe(255);
  });
});
