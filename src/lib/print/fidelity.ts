/**
 * Vector or raster in the print file? Vectorisation is not a guarantee: flat artwork (logos, cartoons)
 * usually traces cleanly and stays sharp at any size, while photographs and smooth gradients lose
 * information when traced. So the decision is made from two facts, both measured, never assumed: what
 * kind of picture it is, and how closely the traced version matches the prepared raster.
 */
import type { Analysis } from "../vector/types";
import type { PrintMode, Raster } from "./types";

export interface Fidelity {
  /** Peak signal-to-noise ratio of the traced picture against the prepared one, dB (Infinity = identical). */
  psnr: number;
  /** 0–100, a friendlier reading of the PSNR. */
  score: number;
  /** Mean absolute difference per channel, 0–255. */
  meanError: number;
}

/** Both pictures are composited over white first, so transparent areas compare as paper. Sizes must match. */
export function compareRasters(a: Raster, b: Raster): Fidelity {
  if (a.width !== b.width || a.height !== b.height) throw new Error("The pictures to compare must have the same size.");
  const n = a.width * a.height;
  let sq = 0;
  let abs = 0;
  for (let i = 0; i < n; i++) {
    const aa = a.data[i * 4 + 3] / 255;
    const ba = b.data[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) {
      const x = a.data[i * 4 + c] * aa + 255 * (1 - aa);
      const y = b.data[i * 4 + c] * ba + 255 * (1 - ba);
      const d = x - y;
      sq += d * d;
      abs += Math.abs(d);
    }
  }
  const mse = sq / (n * 3);
  const psnr = mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
  const score = Math.max(0, Math.min(100, Math.round(((Math.min(psnr, 40) - 14) / (36 - 14)) * 100)));
  return { psnr, score, meanError: abs / (n * 3) };
}

export interface PrintModeAdvice {
  mode: PrintMode;
  reason: string;
}

/** The recommended way to carry the artwork in the print file, with the reason in words. */
export function recommendPrintMode(analysis: Pick<Analysis, "gradients" | "flatness" | "dominantColors" | "noise" | "suggestedPreset"> | null, fidelity: Fidelity | null): PrintModeAdvice {
  if (analysis) {
    if (analysis.suggestedPreset === "photo" || analysis.dominantColors >= 40 || analysis.flatness < 0.55) {
      return { mode: "raster", reason: "This looks like a photograph or a detailed picture. Tracing it would flatten the colours, so the print file keeps the high-resolution picture." };
    }
    if (analysis.gradients > 0.3) {
      return { mode: "raster", reason: "The artwork has smooth colour gradients, which tracing turns into visible steps. The print file keeps the high-resolution picture." };
    }
  }
  if (!fidelity) return { mode: "raster", reason: "The artwork has not been traced yet. Run the vectorisation to compare it with the original, or keep the high-resolution picture." };
  if (fidelity.score >= 88) return { mode: "vector", reason: `The traced version matches the original closely (${fidelity.score}% match) and stays sharp at any size.` };
  if (fidelity.score >= 75) return { mode: "raster", reason: `The traced version is close but not exact (${fidelity.score}% match). Review the comparison; the safe choice is the high-resolution picture.` };
  return { mode: "raster", reason: `The traced version differs noticeably from the original (${fidelity.score}% match), so the print file keeps the high-resolution picture.` };
}
