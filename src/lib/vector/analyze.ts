/**
 * Stage 2 — image analysis. Looks at a picture once and answers the questions that decide how it
 * should be vectorized: is it flat artwork or a photograph? does it have transparency? is it a
 * noisy scan? is it an enlarged pixel grid? The answers choose the preset and the palette size —
 * so the first result is already sensible without the user touching a setting.
 *
 * Everything here is cheap classical image statistics (histograms, finite differences); no models.
 */
import { rgbToOklab } from "./color";
import { detectBlocks, resampleRaster, type Raster } from "./resample";
import type { Analysis, BaseImage, PresetId } from "./types";

const ANALYSIS_LONG_SIDE = 384;

export const PRESET_KIND: Record<PresetId, string> = {
  logo: "Logo",
  flat: "Flat illustration",
  sticker: "Sticker",
  icon: "Icon",
  sketch: "Drawing or sketch",
  detailed: "Detailed illustration",
  photo: "Photograph",
};

function lumaOf(r: number, g: number, b: number) {
  return (r * 54 + g * 183 + b * 19) >> 8; // Rec.709 weights, integer
}

/** Robust noise estimate (Immerkaer's Laplacian filter with a median instead of a mean, so edges don't count). */
function estimateNoise(img: Raster): number {
  const { width: w, height: h, data } = img;
  if (w < 8 || h < 8) return 0;
  const luma = new Int16Array(w * h);
  for (let i = 0, n = w * h; i < n; i++) {
    luma[i] = lumaOf(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  const hist = new Uint32Array(2048);
  let count = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 400_000)));
  for (let y = 1; y < h - 1; y += step) {
    for (let x = 1; x < w - 1; x += step) {
      const i = y * w + x;
      // Skip transparent pixels: their colour is meaningless.
      if (data[i * 4 + 3] < 128) continue;
      const v =
        luma[i - w - 1] - 2 * luma[i - w] + luma[i - w + 1] -
        2 * luma[i - 1] + 4 * luma[i] - 2 * luma[i + 1] +
        luma[i + w - 1] - 2 * luma[i + w] + luma[i + w + 1];
      const a = Math.min(2047, Math.abs(v));
      hist[a]++;
      count++;
    }
  }
  if (count === 0) return 0;
  let acc = 0;
  const half = count / 2;
  let median = 0;
  for (let i = 0; i < 2048; i++) {
    acc += hist[i];
    if (acc >= half) {
      median = i;
      break;
    }
  }
  // For Gaussian noise of deviation σ the filter output has deviation 6σ, whose median |x| is 0.6745·6σ.
  return median / 4.047;
}

interface ColorStats {
  dominantColors: number;
  flatness: number;
  edgeDensity: number;
  gradients: number;
  lowChroma: number;
  paperLevel: number;
  inkFraction: number;
  midTone: number;
}

function colorStats(img: Raster): ColorStats {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const bins = new Uint32Array(4096);
  const lab = new Float32Array(3);
  let opaque = 0;
  let lowChromaCount = 0;
  const lumaHist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (data[p + 3] < 128) continue;
    opaque++;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    bins[((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)]++;
    lumaHist[lumaOf(r, g, b)]++;
    rgbToOklab(r, g, b, lab);
    if (Math.hypot(lab[1], lab[2]) < 7) lowChromaCount++;
  }
  if (opaque === 0) {
    return { dominantColors: 0, flatness: 1, edgeDensity: 0, gradients: 0, lowChroma: 1, paperLevel: 255, inkFraction: 0, midTone: 0 };
  }

  // Dominant colours: significant bins, with touching bins (≤ 1 step apart on each channel) counted once,
  // so a flat colour sitting on a bin boundary isn't counted twice.
  const minShare = Math.max(2, Math.round(opaque * 0.002));
  const sig: number[] = [];
  for (let b = 0; b < 4096; b++) if (bins[b] >= minShare) sig.push(b);
  const parent = new Map<number, number>(sig.map((b) => [b, b]));
  const find = (x: number): number => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    while (parent.get(x) !== r) {
      const nx = parent.get(x)!;
      parent.set(x, r);
      x = nx;
    }
    return r;
  };
  for (const b of sig) {
    const br = b >> 8;
    const bg = (b >> 4) & 15;
    const bb = b & 15;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dg = -1; dg <= 1; dg++) {
        for (let db = -1; db <= 1; db++) {
          if (!dr && !dg && !db) continue;
          const r2 = br + dr;
          const g2 = bg + dg;
          const b2 = bb + db;
          if (r2 < 0 || g2 < 0 || b2 < 0 || r2 > 15 || g2 > 15 || b2 > 15) continue;
          const nb = (r2 << 8) | (g2 << 4) | b2;
          if (parent.has(nb)) {
            const a = find(b);
            const c = find(nb);
            if (a !== c) parent.set(a, c);
          }
        }
      }
    }
  }
  const groupCount = new Map<number, number>();
  for (const b of sig) {
    const root = find(b);
    groupCount.set(root, (groupCount.get(root) ?? 0) + bins[b]);
  }
  const groups = [...groupCount.values()].sort((a, b) => b - a);
  const dominantColors = groups.filter((g) => g >= opaque * 0.004).length;

  const sorted = Array.from(bins).sort((a, b) => b - a);
  let top = 0;
  for (let i = 0; i < 12; i++) top += sorted[i];
  const flatness = top / opaque;

  // Edges & smooth ramps from neighbour differences.
  let edges = 0;
  let ramps = 0;
  let measured = 0;
  const rampCandidates = new Uint8Array(n);
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const p = (y * w + x) * 4;
      if (data[p + 3] < 128) continue;
      const px = p + 4;
      const py = p + w * 4;
      const dx = Math.max(Math.abs(data[p] - data[px]), Math.abs(data[p + 1] - data[px + 1]), Math.abs(data[p + 2] - data[px + 2]));
      const dy = Math.max(Math.abs(data[p] - data[py]), Math.abs(data[p + 1] - data[py + 1]), Math.abs(data[p + 2] - data[py + 2]));
      const d = Math.max(dx, dy);
      measured++;
      if (d > 40) edges++;
      else if (d >= 1 && d <= 10) rampCandidates[y * w + x] = 1;
    }
  }
  // A "ramp" pixel is one whose neighbourhood keeps changing slowly — not a flat area with a bit of JPEG noise.
  for (let y = 1; y < h - 2; y++) {
    for (let x = 1; x < w - 2; x++) {
      const i = y * w + x;
      if (!rampCandidates[i]) continue;
      const around = rampCandidates[i - 1] + rampCandidates[i + 1] + rampCandidates[i - w] + rampCandidates[i + w];
      if (around >= 3) ramps++;
    }
  }

  // Luma histogram → paper level (bright mode) and ink fraction, for line-art detection.
  let paperLevel = 255;
  let best = -1;
  for (let l = 255; l >= 96; l--) {
    let s = 0;
    for (let k = -6; k <= 6; k++) s += lumaHist[Math.min(255, Math.max(0, l + k))];
    if (s > best) {
      best = s;
      paperLevel = l;
    }
  }
  let ink = 0;
  let mid = 0;
  for (let l = 0; l < 256; l++) {
    if (l < paperLevel - 70) ink += lumaHist[l];
    else if (l < paperLevel - 24) mid += lumaHist[l];
  }

  return {
    dominantColors,
    flatness,
    edgeDensity: measured ? edges / measured : 0,
    gradients: measured ? ramps / measured : 0,
    lowChroma: lowChromaCount / opaque,
    paperLevel,
    inkFraction: ink / opaque,
    midTone: mid / opaque,
  };
}

/** How unevenly the "paper" is lit: spread of the 85th-percentile brightness across a coarse grid (levels of 255). */
function lightingVariation(img: Raster): number {
  const { width: w, height: h, data } = img;
  const G = 8;
  const cells: number[] = [];
  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      const x0 = Math.floor((gx * w) / G);
      const x1 = Math.floor(((gx + 1) * w) / G);
      const y0 = Math.floor((gy * h) / G);
      const y1 = Math.floor(((gy + 1) * h) / G);
      const hist = new Uint32Array(256);
      let c = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = (y * w + x) * 4;
          if (data[p + 3] < 128) continue;
          hist[lumaOf(data[p], data[p + 1], data[p + 2])]++;
          c++;
        }
      }
      if (c < 16) continue;
      let acc = 0;
      const target = c * 0.85;
      for (let l = 0; l < 256; l++) {
        acc += hist[l];
        if (acc >= target) {
          cells.push(l);
          break;
        }
      }
    }
  }
  if (cells.length < 4) return 0;
  cells.sort((a, b) => a - b);
  return cells[Math.floor(cells.length * 0.95)] - cells[Math.floor(cells.length * 0.05)];
}

export function analyzeImage(base: BaseImage): Analysis {
  const { width: w, height: h, data } = base;
  const n = w * h;

  // Alpha
  let transparent = 0;
  let nonTransparent = 0;
  let softInterior = 0;
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3];
    if (a < 16) transparent++;
    else nonTransparent++;
  }
  if (transparent > 0 && nonTransparent > 0) {
    // Semi-transparent pixels whose neighbours are semi-transparent too (soft shadows, glass),
    // as opposed to the one-pixel anti-aliased rim around an opaque shape.
    const semi = (i: number) => {
      const a = data[i * 4 + 3];
      return a >= 16 && a <= 239;
    };
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const i = y * w + x;
        if (!semi(i)) continue;
        if (semi(i - 1) && semi(i + 1) && semi(i - w) && semi(i + w)) softInterior++;
      }
    }
  }
  const transparentFraction = transparent / n;
  const translucent = nonTransparent > 0 && softInterior / nonTransparent > 0.02;

  // Colour & structure on a reduced copy
  const longSide = Math.max(w, h);
  const small: Raster =
    longSide > ANALYSIS_LONG_SIDE
      ? resampleRaster(base, Math.round((w * ANALYSIS_LONG_SIDE) / longSide), Math.round((h * ANALYSIS_LONG_SIDE) / longSide))
      : base;
  const stats = colorStats(small);
  const noise = estimateNoise(base);

  // Pixel-art enlargements only make sense on the picture as decoded (not on a shrunk copy).
  let blockSize = 1;
  if (base.nativeWidth === w && base.nativeHeight === h) {
    const blocks = detectBlocks(base);
    if (blocks) blockSize = blocks.size;
  }

  const lightVar = stats.lowChroma > 0.8 ? lightingVariation(small) : 0;
  const lineArt = stats.lowChroma >= 0.85 && stats.paperLevel >= 150 && stats.inkFraction > 0.004 && stats.inkFraction < 0.38 && stats.flatness < 0.995;
  const hasAlpha = transparentFraction >= 0.03;

  // ---- classification -------------------------------------------------------------------
  const effectiveLong = longSide / blockSize;
  let suggestedPreset: PresetId;
  if (hasAlpha) {
    suggestedPreset = stats.flatness >= 0.7 || stats.dominantColors <= 14 ? "sticker" : "detailed";
  } else if (lineArt && (noise > 0.8 || lightVar > 10 || stats.midTone > 0.06 || stats.paperLevel < 235) && stats.inkFraction < 0.15) {
    // Thin ink on paper that isn't perfectly clean: a drawing or a scan.
    suggestedPreset = "sketch";
  } else if (lineArt && stats.dominantColors <= 3 && stats.midTone < 0.06 && noise <= 0.8) {
    suggestedPreset = "logo";
  } else if (effectiveLong <= 256 && stats.dominantColors <= 12 && stats.flatness >= 0.8) {
    suggestedPreset = "icon";
  } else if (stats.dominantColors <= 4 && stats.flatness >= 0.9) {
    suggestedPreset = "logo";
  } else if (stats.flatness >= 0.78 && stats.dominantColors <= 28) {
    suggestedPreset = "flat";
  } else if (stats.gradients >= 0.22 || stats.flatness < 0.45 || stats.dominantColors > 40) {
    suggestedPreset = "photo";
  } else {
    suggestedPreset = "detailed";
  }

  const suggestedColors = Math.max(
    2,
    Math.min(suggestedPreset === "photo" ? 24 : suggestedPreset === "detailed" ? 24 : 16, stats.dominantColors + (suggestedPreset === "logo" ? 1 : 2)),
  );

  return {
    width: w,
    height: h,
    transparentFraction,
    translucent,
    dominantColors: stats.dominantColors,
    flatness: stats.flatness,
    edgeDensity: stats.edgeDensity,
    noise,
    gradients: stats.gradients,
    lineArt,
    blockSize,
    lightingVariation: lightVar,
    suggestedPreset,
    suggestedColors,
    kind: PRESET_KIND[suggestedPreset],
  };
}
