export type DetailLevel = "low" | "medium" | "high";
export type PaletteMode = "auto" | "brand";

export interface TraceSettings {
  /** Working resolution + how small a shape can be before it's dropped. */
  detail: DetailLevel;
  /** Number of flat colors in "auto" mode (2–24). */
  colors: number;
  /** 0–100. Rounds pixel stair-steps into smooth curves. */
  smoothness: number;
  /** auto = keep the image's own colors; brand = snap every shape to the brand palette. */
  paletteMode: PaletteMode;
  /** Hex colors used when paletteMode === "brand". */
  brandPalette: string[];
  /** Removes isolated stray pixels before tracing. */
  despeckle: boolean;
}

export const DEFAULT_SETTINGS: Omit<TraceSettings, "brandPalette"> = {
  detail: "medium",
  colors: 8,
  smoothness: 55,
  paletteMode: "auto",
  despeckle: true,
};

export type Stage = "decode" | "resample" | "smooth" | "quantize" | "trace" | "assemble";

export const STAGE_LABEL: Record<Stage, string> = {
  decode: "Reading image",
  resample: "Upscaling",
  smooth: "Smoothing edges",
  quantize: "Flattening colors",
  trace: "Tracing vector paths",
  assemble: "Building SVG",
};

export interface TraceResult {
  /** SVG inner markup (groups of paths) in a 0..width × 0..height coordinate space. */
  inner: string;
  width: number;
  height: number;
  /** Final palette as hex, ordered by coverage (largest first). */
  palette: string[];
  pathCount: number;
  ms: number;
  sourceWidth: number;
  sourceHeight: number;
}

export type WorkerRequest = {
  type: "trace";
  jobId: number;
  file: Blob;
  settings: TraceSettings;
};

export type WorkerResponse =
  | { type: "progress"; jobId: number; stage: Stage }
  | { type: "result"; jobId: number; result: TraceResult }
  | { type: "error"; jobId: number; message: string };
