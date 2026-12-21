/**
 * Shared types and defaults for print preparation.
 *
 * Conventions used everywhere in src/lib/print:
 *  - lengths are millimetres, angles are degrees, colours are "#rrggbb";
 *  - a sticker's own coordinate system has its origin at the top-left corner of the ARTWORK image,
 *    x to the right, y DOWN. Outlines may extend into negative coordinates (the border and the cut
 *    line sit outside the artwork);
 *  - a polygon is an array of points, closed implicitly (the last point is not repeated).
 */

export interface Raster {
  width: number;
  height: number;
  /** RGBA, straight (non-premultiplied) alpha, 8 bit. */
  data: Uint8ClampedArray | Uint8Array;
}

export type SheetFormatId = "A4" | "A3";

export interface SheetFormat {
  id: SheetFormatId;
  label: string;
  widthMm: number;
  heightMm: number;
  /** Paper area relative to A4 (A3 = 2). Used to compare plans. */
  areaUnits: number;
}

export const SHEET_FORMATS: Record<SheetFormatId, SheetFormat> = {
  A4: { id: "A4", label: "A4", widthMm: 210, heightMm: 297, areaUnits: 1 },
  A3: { id: "A3", label: "A3", widthMm: 297, heightMm: 420, areaUnits: 2 },
};

export type SheetChoice = "auto" | SheetFormatId;

// ---------------------------------------------------------------------------
// Sticker
// ---------------------------------------------------------------------------

/** How the sticker artwork came about (what the administrator chose at the "detect" step). */
export type StickerSource = "transparent" | "background-removed" | "whole-image";

export interface StickerConfig {
  /** Printed border around the artwork, in mm (0 = none). */
  borderMm: number;
  borderColor: string;
  /**
   * Extra distance between the OUTER EDGE OF THE BORDER and the cut path, in mm. The space is
   * printed in the border colour too, so the cutter never lands on bare material.
   */
  cutMarginMm: number;
  /** The printed border colour keeps going this far beyond the cut path, in mm. */
  bleedMm: number;
  /** Smallest radius of the cut path's inside corners, in mm (also bridges gaps narrower than 2×). */
  smoothMm: number;
  /** Pixels with alpha at or above this (0–255) count as artwork. */
  alphaThreshold: number;
  /** Isolated specks smaller than this (mm²) are ignored when shaping the outline. */
  speckMm2: number;
  /** PREVIEW ONLY: a soft drop shadow under the sticker. Never exported to production files. */
  previewShadow: boolean;
  /** PREVIEW ONLY: draw the cut path over the preview. */
  showCutline: boolean;
}

export const DEFAULT_STICKER_CONFIG: StickerConfig = {
  borderMm: 2,
  borderColor: "#ffffff",
  cutMarginMm: 0.5,
  bleedMm: 1,
  smoothMm: 1,
  alphaThreshold: 96,
  speckMm2: 0.5,
  previewShadow: true,
  showCutline: true,
};

export const STICKER_LIMITS = {
  borderMm: [0, 20],
  cutMarginMm: [0, 10],
  bleedMm: [0, 5],
  smoothMm: [0, 10],
  alphaThreshold: [8, 250],
} as const;

// ---------------------------------------------------------------------------
// Poster
// ---------------------------------------------------------------------------

export type FrameColorId = "white" | "black" | "cream" | "custom";

export const FRAME_COLORS: Record<Exclude<FrameColorId, "custom">, { label: string; hex: string }> = {
  white: { label: "White", hex: "#ffffff" },
  black: { label: "Black", hex: "#111111" },
  cream: { label: "Cream", hex: "#f3ead6" },
};

export interface PosterConfig {
  frame: {
    enabled: boolean;
    colorId: FrameColorId;
    /** Used when colorId is "custom" (and always kept in step with the preset otherwise). */
    color: string;
    /** "percent" is a share of the poster's shorter side, so a border looks the same on every size. */
    thicknessMode: "percent" | "mm";
    thickness: number;
    /** contain keeps the whole artwork; cover fills the inner area and trims the overflow. */
    fit: "contain" | "cover";
    /**
     * The administrator has approved this frame as part of the PRINTED poster. When false the frame
     * is only drawn in mockups ("mockup frame") and never appears in a print file.
     */
    printed: boolean;
  };
  /** Extra printed area beyond the trim edge, mm. */
  bleedMm: number;
}

export const DEFAULT_POSTER_CONFIG: PosterConfig = {
  frame: { enabled: false, colorId: "white", color: "#ffffff", thicknessMode: "percent", thickness: 5, fit: "contain", printed: false },
  bleedMm: 0,
};

// ---------------------------------------------------------------------------
// Print settings (supplier conventions) and artwork versions
// ---------------------------------------------------------------------------

export interface CutlineConvention {
  /** "spot" = a named Separation colour (CutContour…); "rgb" = a plain RGB stroke on its own layer. */
  mode: "spot" | "rgb";
  /** Name of the spot colour as the supplier's RIP expects it. */
  spotName: string;
  /** Name of the PDF layer (optional content group) that holds the cut paths. */
  layerName: string;
  /** CMYK (0–1) the spot falls back to for viewers that don't know it. */
  alt: [number, number, number, number];
  /** Stroke colour for "rgb" mode, and the on-screen colour in previews. */
  rgb: string;
  /** Stroke width in points (a hairline is 0.25). */
  strokePt: number;
  /** Set the stroke to overprint so it never knocks out the artwork under it. */
  overprint: boolean;
}

export const DEFAULT_CUTLINE: CutlineConvention = {
  mode: "spot",
  spotName: "CutContour",
  layerName: "CutContour",
  alt: [0, 1, 0, 0],
  rgb: "#ff00ff",
  strokePt: 0.25,
  overprint: true,
};

export interface PrintSettings {
  defaultSheet: SheetChoice;
  /** Unprintable / safe margin around every sheet, mm. */
  marginMm: number;
  /** Smallest distance between two cut paths, mm. */
  minSpacingMm: number;
  allowRotation: boolean;
  rotationStepDeg: 90 | 45 | 30 | 15;
  /** Images are never embedded above this resolution. */
  maxDpi: number;
  /** Printed job information in the sheet margin (on a layer that does not print). */
  slug: boolean;
  cutline: CutlineConvention;
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  defaultSheet: "auto",
  marginMm: 10,
  minSpacingMm: 3,
  allowRotation: true,
  rotationStepDeg: 90,
  maxDpi: 600,
  slug: true,
  cutline: DEFAULT_CUTLINE,
};

export type PrintMode = "vector" | "raster";
export type ArtworkKind = "sticker" | "poster";

/** Everything a version needs that has no column of its own. Stored as JSON, versioned by `schema`. */
export interface ArtworkConfig {
  schema: 1;
  kind: ArtworkKind;
  /** Sticker: how the artwork was obtained. */
  source?: StickerSource;
  sticker?: StickerConfig;
  poster?: PosterConfig;
  vector?: {
    approved: boolean;
    /** The engine settings that produced the approved vector (kept so it can be reproduced). */
    settings?: unknown;
    /** 0–100, how closely the vector matches the prepared raster. */
    fidelity?: number | null;
    recommended?: PrintMode;
    reason?: string;
  };
  print: { mode: PrintMode };
  /** Sticker, optional: the size (mm) the preparation was reviewed at. */
  reviewedSizeMm?: { width: number; height: number };
}

export function defaultArtworkConfig(kind: ArtworkKind, source: StickerSource = "transparent"): ArtworkConfig {
  return kind === "sticker"
    ? { schema: 1, kind, source, sticker: { ...DEFAULT_STICKER_CONFIG }, print: { mode: "raster" } }
    : { schema: 1, kind, poster: structuredClone(DEFAULT_POSTER_CONFIG), print: { mode: "raster" } };
}
