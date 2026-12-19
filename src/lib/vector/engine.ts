/**
 * The Studio engine: raster picture in → clean, editable SVG out.
 *
 *   decode ▸ analyse ▸ prepare ▸ colours ▸ segment ▸ clean ▸ topology ▸ curves ▸ svg
 *
 * Every stage is a pure function of the previous stage's output and a small slice of the settings.
 * An `EngineCache` remembers each stage's result under the settings that produced it, so moving a
 * geometry slider re-fits curves without redoing colour work, and changing the palette does not
 * re-decode or re-resample the picture.
 *
 * This module is DOM-free: it runs unchanged in Node (tests) and in a Web Worker (the app).
 */
import { analyzeImage } from "./analyze";
import { makeChainFitter, type ChainCurve, type CurveParams } from "./curves";
import { sanitizeSettings } from "./presets";
import { prepareImage, type Prepared } from "./prepare";
import { assignLabels, buildPalette, edgeMask, type Palette } from "./quantize";
import { cleanRegions, majorityFilter, removeBackground, removePixelSpecks } from "./segment";
import { writeSvg } from "./svg";
import { buildTopology, type Topology } from "./topology";
import type { Analysis, BaseImage, EngineHooks, Stage, VectorResult, VectorSettings } from "./types";

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

interface Entry<T> {
  key: string;
  value: T;
}

export interface EngineCache {
  base?: BaseImage;
  analysis?: Analysis;
  prep?: Entry<Prepared>;
  colors?: Entry<{ palette: Palette; labels: Uint8Array; edgeFraction: number }>;
  segment?: Entry<{ labels: Uint8Array; warnings: string[] }>;
  topology?: Entry<Topology>;
  curves?: Entry<ChainCurve[]>;
}

export function createEngineCache(): EngineCache {
  return {};
}

export interface EngineOptions {
  analysis?: Analysis | null;
  hooks?: EngineHooks;
  cache?: EngineCache;
}

const j = (v: unknown) => JSON.stringify(v);

/** Face-count budget per detail level: beyond this the SVG gets too heavy to edit or even display smoothly. */
const MAX_FACES = { low: 8_000, medium: 16_000, high: 30_000 } as const;

/** Maps the user-facing sliders onto the curve-fitting parameters (see curves.ts). */
export function curveParamsFor(s: VectorSettings, stairScale: number, extent: number): CurveParams {
  const st = Math.max(1, stairScale);
  const sm = s.smoothness / 100;
  const cornerSigma = 1 + 0.8 * Math.pow(st, 0.7);
  return {
    sigma: (0.7 + 2.3 * sm) * Math.pow(st, 0.7),
    tolerance: (0.25 + 1.75 * (s.simplify / 100)) * Math.pow(st, 0.6),
    cornerAngle: ((110 - 72 * (s.corners / 100)) * Math.PI) / 180,
    cornerSigma,
    cornerWindow: Math.max(3, Math.round(cornerSigma * 2.6)),
    shapes: s.shapeFitting,
    extent,
    stair: st,
  };
}

export function seamWidthFor(gapFilling: number, nativeLongSide: number): number {
  if (gapFilling <= 0) return 0;
  return Math.max(0.4, (0.8 + 1.6 * (gapFilling / 100)) * (nativeLongSide / 1024));
}

export async function runStudioEngine(base: BaseImage, settingsIn: VectorSettings, opts: EngineOptions = {}): Promise<VectorResult> {
  const settings = sanitizeSettings({ ...settingsIn, engine: "studio" });
  const hooks = opts.hooks;
  const cache = opts.cache ?? createEngineCache();
  if (cache.base !== base) {
    for (const k of Object.keys(cache) as (keyof EngineCache)[]) delete cache[k];
    cache.base = base;
  }
  const stages: Partial<Record<Stage, number>> = {};
  const t0 = now();

  async function step<T>(name: Stage, fn: () => T): Promise<T> {
    hooks?.onStage?.(name);
    if (hooks?.checkpoint) await hooks.checkpoint();
    const s = now();
    const r = fn();
    stages[name] = (stages[name] ?? 0) + (now() - s);
    return r;
  }

  // ---- analysis ---------------------------------------------------------
  let analysis = opts.analysis ?? cache.analysis ?? null;
  if (!analysis) analysis = await step("analyze", () => analyzeImage(base));
  cache.analysis = analysis;

  // ---- prepare ----------------------------------------------------------
  const kPrep = j([settings.transparency, settings.evenLighting, settings.detail, settings.denoise]);
  let prep: Prepared;
  if (cache.prep?.key === kPrep) prep = cache.prep.value;
  else {
    prep = await step("prepare", () => prepareImage(base, settings, analysis));
    cache.prep = { key: kPrep, value: prep };
    delete cache.colors;
    delete cache.segment;
    delete cache.topology;
    delete cache.curves;
  }
  const w = prep.width;
  const h = prep.height;

  // ---- colours ----------------------------------------------------------
  const kCol = kPrep + j([settings.colorMode, settings.maxColors, settings.colorReduction, settings.customPalette]);
  let colors: NonNullable<EngineCache["colors"]>["value"];
  if (cache.colors?.key === kCol) colors = cache.colors.value;
  else {
    colors = await step("colors", () => {
      let edges: Uint8Array | null = edgeMask(prep, prep.stairScale);
      let count = 0;
      for (let i = 0; i < edges.length; i++) count += edges[i];
      const edgeFraction = count / edges.length;
      // When almost everything is "between" two colours (photos, soft gradients) the idea of a clean edge no longer applies.
      if (edgeFraction > 0.38) edges = null;
      const palette = buildPalette(prep, edges, settings);
      const labels = assignLabels(prep, palette, edges);
      return { palette, labels, edgeFraction };
    });
    cache.colors = { key: kCol, value: colors };
    delete cache.segment;
    delete cache.topology;
    delete cache.curves;
  }
  const palette = colors.palette;

  // ---- segment + clean --------------------------------------------------
  const kSeg = kCol + j([settings.removeBackground, settings.speckles, settings.minRegion, settings.fineDetail]);
  let seg: NonNullable<EngineCache["segment"]>["value"];
  if (cache.segment?.key === kSeg) seg = cache.segment.value;
  else {
    const labels = colors.labels.slice();
    const warnings: string[] = [];
    await step("segment", () => {
      if (settings.removeBackground && !removeBackground(labels, w, h, palette)) {
        warnings.push("No uniform background was found around the picture, so nothing was made transparent.");
      }
      removePixelSpecks(labels, w, h);
      if (settings.denoise >= 50) majorityFilter(labels, w, h, settings.denoise >= 80 ? 2 : 1);
    });
    await step("clean", () => {
      const areaScale = Math.pow(Math.max(w, h) / 1024, 2);
      const r = cleanRegions(labels, w, h, palette, {
        minArea: 120 * Math.pow(settings.minRegion / 100, 2) * areaScale,
        speckArea: 40 * Math.pow(settings.speckles / 100, 2) * areaScale,
        fine: settings.fineDetail / 100,
        maxFaces: MAX_FACES[settings.detail],
      });
      if (r.budgetHit) warnings.push("This picture is very detailed. Small regions were merged to keep the SVG light enough to edit.");
    });
    seg = { labels, warnings };
    cache.segment = { key: kSeg, value: seg };
    delete cache.topology;
    delete cache.curves;
  }

  // ---- topology ---------------------------------------------------------
  let topo: Topology;
  if (cache.topology?.key === kSeg) topo = cache.topology.value;
  else {
    topo = await step("topology", () => buildTopology(seg.labels, w, h));
    cache.topology = { key: kSeg, value: topo };
    delete cache.curves;
  }

  // ---- curves -----------------------------------------------------------
  const kCur = kSeg + j([settings.smoothness, settings.corners, settings.simplify, settings.shapeFitting]);
  let curves: ChainCurve[];
  if (cache.curves?.key === kCur) curves = cache.curves.value;
  else {
    hooks?.onStage?.("curves");
    const params = curveParamsFor(settings, prep.stairScale, Math.max(w, h));
    const fit = makeChainFitter(topo, params);
    const out: ChainCurve[] = new Array(topo.chainCount);
    const s = now();
    let sinceYield = 0;
    for (let c = 0; c < topo.chainCount; c++) {
      out[c] = fit(c);
      sinceYield += topo.chainStart[c + 1] - topo.chainStart[c];
      if (sinceYield > 150_000) {
        sinceYield = 0;
        if (hooks?.checkpoint) await hooks.checkpoint();
      }
    }
    stages.curves = (stages.curves ?? 0) + (now() - s);
    curves = out;
    cache.curves = { key: kCur, value: curves };
  }

  // ---- svg --------------------------------------------------------------
  const nativeLong = Math.max(prep.nativeWidth, prep.nativeHeight);
  const svg = await step("svg", () => writeSvg(topo, curves, { map: prep.toNative, palette, gapWidth: seamWidthFor(settings.gapFilling, nativeLong) }));

  const warnings = [...seg.warnings];
  if (analysis.translucent && settings.transparency) {
    warnings.push("Semi-transparent areas (soft shadows, glass) are traced as solid shapes — SVG shapes here are either opaque or absent.");
  }
  if (svg.shapes > 12_000) warnings.push(`${svg.shapes.toLocaleString("en")} shapes: this file is heavy for design tools. Raise "Smallest region" or lower the detail to simplify.`);

  const ms = now() - t0;
  const bytes = svg.inner.length;
  return {
    inner: svg.inner,
    width: prep.nativeWidth,
    height: prep.nativeHeight,
    palette: svg.palette,
    pathCount: svg.shapes,
    stats: {
      shapes: svg.shapes,
      nodes: svg.nodes,
      colors: svg.colors,
      bytes,
      workingWidth: w,
      workingHeight: h,
      upscale: prep.stairScale,
      ms,
      stages,
    },
    analysis,
    warnings,
    settings,
    sourceWidth: prep.nativeWidth,
    sourceHeight: prep.nativeHeight,
    ms,
  };
}
