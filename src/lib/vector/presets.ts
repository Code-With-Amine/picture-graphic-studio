/**
 * Image-type presets. Each one is a complete, tuned set of settings — choosing a preset never hides
 * a control, it just moves them. Users can change anything afterwards.
 */
import { isHexColor } from "./color";
import type { PresetId, VectorSettings } from "./types";

export const BASE_SETTINGS: VectorSettings = {
  engine: "studio",
  colorMode: "auto",
  maxColors: 12,
  colorReduction: 50,
  customPalette: [],
  detail: "high",
  fineDetail: 60,
  minRegion: 15,
  smoothness: 50,
  corners: 60,
  simplify: 40,
  shapeFitting: true,
  denoise: 15,
  speckles: 30,
  gapFilling: 50,
  evenLighting: false,
  transparency: true,
  removeBackground: false,
};

export interface PresetInfo {
  id: PresetId;
  label: string;
  /** One line for the preset card. */
  blurb: string;
  settings: VectorSettings;
}

function preset(id: PresetId, label: string, blurb: string, over: Partial<VectorSettings>): PresetInfo {
  return { id, label, blurb, settings: { ...BASE_SETTINGS, ...over } };
}

export const PRESETS: Record<PresetId, PresetInfo> = {
  logo: preset("logo", "Logo", "Few colours, crisp corners, true circles.", {
    maxColors: 8,
    colorReduction: 65,
    fineDetail: 70,
    minRegion: 10,
    smoothness: 40,
    corners: 75,
    simplify: 35,
    denoise: 10,
    speckles: 35,
  }),
  flat: preset("flat", "Flat illustration", "Solid colour shapes with clean edges.", {
    maxColors: 16,
    colorReduction: 50,
    fineDetail: 60,
    minRegion: 12,
    smoothness: 50,
    corners: 60,
    simplify: 40,
    denoise: 20,
  }),
  sticker: preset("sticker", "Sticker", "Bold shapes on a transparent background.", {
    maxColors: 12,
    colorReduction: 55,
    fineDetail: 65,
    minRegion: 10,
    smoothness: 52,
    corners: 60,
    simplify: 40,
    denoise: 15,
    gapFilling: 55,
  }),
  icon: preset("icon", "Icon", "Small artwork: precise geometry, minimal clean-up.", {
    maxColors: 8,
    colorReduction: 55,
    fineDetail: 80,
    minRegion: 4,
    smoothness: 40,
    corners: 80,
    simplify: 30,
    denoise: 0,
    speckles: 15,
    gapFilling: 45,
  }),
  sketch: preset("sketch", "Drawing / sketch", "Ink or pencil lines on paper.", {
    maxColors: 3,
    colorReduction: 40,
    fineDetail: 90,
    minRegion: 4,
    smoothness: 55,
    corners: 45,
    simplify: 35,
    shapeFitting: false,
    denoise: 30,
    speckles: 25,
    gapFilling: 30,
    evenLighting: true,
  }),
  detailed: preset("detailed", "Detailed illustration", "Many colours and fine linework.", {
    maxColors: 28,
    colorReduction: 30,
    fineDetail: 75,
    minRegion: 8,
    smoothness: 50,
    corners: 50,
    simplify: 45,
    denoise: 30,
    speckles: 35,
  }),
  photo: preset("photo", "Photograph", "Poster-style artwork. Expect many shapes.", {
    maxColors: 24,
    colorReduction: 25,
    detail: "medium",
    fineDetail: 40,
    minRegion: 35,
    smoothness: 60,
    corners: 35,
    simplify: 60,
    shapeFitting: false,
    denoise: 55,
    speckles: 50,
    gapFilling: 40,
  }),
};

export const PRESET_ORDER: PresetId[] = ["logo", "flat", "sticker", "icon", "sketch", "detailed", "photo"];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** Clamps every field into its valid range so a bad value can never reach the pipeline. */
export function sanitizeSettings(s: VectorSettings): VectorSettings {
  return {
    engine: s.engine === "classic" ? "classic" : "studio",
    colorMode: s.colorMode === "original" || s.colorMode === "custom" ? s.colorMode : "auto",
    maxColors: Math.round(clamp(s.maxColors, 2, 64)),
    colorReduction: clamp(s.colorReduction, 0, 100),
    customPalette: s.customPalette.filter((c) => isHexColor(c)).slice(0, 64),
    detail: s.detail === "low" || s.detail === "medium" ? s.detail : "high",
    fineDetail: clamp(s.fineDetail, 0, 100),
    minRegion: clamp(s.minRegion, 0, 100),
    smoothness: clamp(s.smoothness, 0, 100),
    corners: clamp(s.corners, 0, 100),
    simplify: clamp(s.simplify, 0, 100),
    shapeFitting: !!s.shapeFitting,
    denoise: clamp(s.denoise, 0, 100),
    speckles: clamp(s.speckles, 0, 100),
    gapFilling: clamp(s.gapFilling, 0, 100),
    evenLighting: !!s.evenLighting,
    transparency: !!s.transparency,
    removeBackground: !!s.removeBackground,
  };
}

/** True if two settings differ only in fields that don't affect which preset they came from. */
export function settingsEqual(a: VectorSettings, b: VectorSettings): boolean {
  return JSON.stringify(sanitizeSettings(a)) === JSON.stringify(sanitizeSettings(b));
}

/** Which preset the settings still match exactly, if any. */
export function matchingPreset(s: VectorSettings): PresetId | null {
  for (const id of PRESET_ORDER) {
    const p = PRESETS[id].settings;
    if (settingsEqual({ ...s, customPalette: [], engine: "studio" }, { ...p, customPalette: [], engine: "studio" })) return id;
  }
  return null;
}
