/**
 * The original ImageTracer-based pipeline, kept as a selectable engine ("Classic") and as the
 * baseline the Studio engine is measured against. It works on its own, smaller working copy and has
 * far fewer controls, so only the settings it understands are mapped across.
 */
import { vectorize, workingSize } from "../pipeline/core";
import type { TraceSettings } from "../pipeline/types";
import { resampleRaster } from "./resample";
import type { BaseImage, EngineHooks, VectorResult, VectorSettings } from "./types";

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function classicSettings(s: VectorSettings): TraceSettings {
  const brand = s.colorMode === "custom" && s.customPalette.length > 0;
  return {
    detail: s.detail,
    colors: Math.min(24, Math.max(2, s.maxColors)),
    smoothness: s.smoothness,
    paletteMode: brand ? "brand" : "auto",
    brandPalette: s.customPalette,
    despeckle: s.speckles > 0 || s.denoise > 0,
  };
}

export async function runClassicEngine(base: BaseImage, settings: VectorSettings, hooks?: EngineHooks): Promise<VectorResult> {
  const t0 = now();
  hooks?.onStage?.("classic");
  if (hooks?.checkpoint) await hooks.checkpoint();
  const trace = classicSettings(settings);
  const { width, height, scale } = workingSize(base.nativeWidth, base.nativeHeight, trace.detail);
  const img = resampleRaster(base, width, height);
  const out = vectorize({ width, height, data: img.data }, trace, scale);
  const ms = now() - t0;
  const nodes = (out.inner.match(/[LQC]/g) ?? []).length;
  return {
    inner: out.inner,
    width,
    height,
    palette: out.palette.map((c) => c.toUpperCase()),
    pathCount: out.pathCount,
    stats: {
      shapes: out.pathCount,
      nodes,
      colors: out.palette.length,
      bytes: out.inner.length,
      workingWidth: width,
      workingHeight: height,
      upscale: Math.max(1, scale),
      ms,
      stages: { classic: ms },
    },
    analysis: null,
    warnings: [],
    settings,
    sourceWidth: base.nativeWidth,
    sourceHeight: base.nativeHeight,
    ms,
  };
}
