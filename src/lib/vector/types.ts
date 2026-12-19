/**
 * Shared types for the StreamSphere vector engine ("Studio engine").
 *
 * The engine is a chain of small, separately testable stages. Nothing in `src/lib/vector`
 * touches the DOM except `engine.worker.ts` and `useVectorEngine.ts`, so every stage runs
 * in Node for tests and in a Web Worker in the app.
 */

export type PresetId = "logo" | "flat" | "sticker" | "icon" | "sketch" | "detailed" | "photo";

/** auto = pick a good, small palette · original = keep every distinct colour · custom = snap to your colours */
export type ColorMode = "auto" | "original" | "custom";
export type DetailLevel = "low" | "medium" | "high";
export type EngineId = "studio" | "classic";

/** Every field maps to a real parameter of the pipeline — there are no decorative controls. */
export interface VectorSettings {
  engine: EngineId;

  // Colour
  colorMode: ColorMode;
  /** Upper bound on palette size (2–64). In "auto" the engine may use fewer. */
  maxColors: number;
  /** 0–100. How readily similar colours are merged (higher = flatter, fewer colours). */
  colorReduction: number;
  /** Hex colours used when colorMode === "custom". */
  customPalette: string[];

  // Detail
  /** Working resolution: low ≈ 0.7 MP, medium ≈ 1.5 MP, high ≈ 2.6 MP. */
  detail: DetailLevel;
  /** 0–100. Protects thin lines and small high-contrast shapes from clean-up. */
  fineDetail: number;
  /** 0–100. Regions smaller than this are merged into their best neighbour. */
  minRegion: number;

  // Geometry
  /** 0–100. How strongly pixel stair-steps are rounded into curves. */
  smoothness: number;
  /** 0–100. Higher keeps more (and gentler) corners sharp; lower rounds them. */
  corners: number;
  /** 0–100. Higher = fewer anchor points and a looser fit. */
  simplify: number;
  /** Recognise straight lines, true circular arcs and circles instead of generic curves. */
  shapeFitting: boolean;

  // Clean-up
  /** 0–100. Edge-preserving noise reduction applied before colours are found. */
  denoise: number;
  /** 0–100. Removes isolated specks. */
  speckles: number;
  /** 0–100. Width of the hairline-hiding layer under neighbouring shapes (0 = off). */
  gapFilling: number;
  /** Corrects uneven lighting (scans, photos of paper) before finding colours. */
  evenLighting: boolean;

  // Transparency
  /** Keep transparent areas transparent. Off = flatten onto white first. */
  transparency: boolean;
  /** Make the background region connected to the image border transparent. */
  removeBackground: boolean;
}

export type Stage =
  | "decode"
  | "analyze"
  | "prepare"
  | "denoise"
  | "colors"
  | "segment"
  | "clean"
  | "topology"
  | "curves"
  | "svg"
  // classic engine
  | "classic";

export const STAGE_LABEL: Record<Stage, string> = {
  decode: "Reading image",
  analyze: "Analysing artwork",
  prepare: "Preparing pixels",
  denoise: "Reducing noise",
  colors: "Finding colours",
  segment: "Separating regions",
  clean: "Cleaning up shapes",
  topology: "Mapping boundaries",
  curves: "Fitting curves",
  svg: "Writing SVG",
  classic: "Tracing shapes",
};

/** A decoded picture, capped in size, that every run starts from. RGBA, straight (non-premultiplied) alpha. */
export interface BaseImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  /** Size of the file's picture. Larger than width/height when it was shrunk to fit the memory budget. */
  nativeWidth: number;
  nativeHeight: number;
}

export interface Analysis {
  width: number;
  height: number;
  /** Pixels that are not fully opaque / that are essentially invisible. */
  transparentFraction: number;
  /** True when many pixels are genuinely translucent (soft shadows, glass) rather than just anti-aliased. */
  translucent: boolean;
  /** Number of distinct, significant colours (0–64+). */
  dominantColors: number;
  /** Share of pixels covered by the 12 most common colours (1 = perfectly flat artwork). */
  flatness: number;
  /** Share of pixels sitting on strong edges. */
  edgeDensity: number;
  /** Estimated random noise (levels of 255). */
  noise: number;
  /** Share of pixels in smooth colour ramps. */
  gradients: number;
  /** Dark strokes on a light page. */
  lineArt: boolean;
  /** Side of the square "pixels" when the picture is a nearest-neighbour enlargement (1 = none). */
  blockSize: number;
  /** Unevenness of the page brightness (for sketches/scans). */
  lightingVariation: number;
  suggestedPreset: PresetId;
  suggestedColors: number;
  /** Human-readable description of the artwork type. */
  kind: string;
}

export interface VectorStats {
  /** Filled shapes (faces) in the SVG. */
  shapes: number;
  /** Anchor points across all unique boundaries. */
  nodes: number;
  /** Distinct colours used. */
  colors: number;
  /** Size of the SVG markup in bytes (inner markup, before framing). */
  bytes: number;
  workingWidth: number;
  workingHeight: number;
  /** Working pixels per native pixel. */
  upscale: number;
  ms: number;
  /** Milliseconds per stage. */
  stages: Partial<Record<Stage, number>>;
}

export interface VectorResult {
  /** SVG inner markup, in native-pixel coordinates (0..width × 0..height). */
  inner: string;
  /** Native size of the vector canvas. */
  width: number;
  height: number;
  /** Final palette as hex, largest coverage first. */
  palette: string[];
  /** Number of shapes (kept for the UI's "shapes" readout). */
  pathCount: number;
  stats: VectorStats;
  analysis: Analysis | null;
  warnings: string[];
  /** The effective settings after clamping, so the UI can show what actually ran. */
  settings: VectorSettings;
  /** Source dimensions (alias of width/height; kept for compatibility with the classic result). */
  sourceWidth: number;
  sourceHeight: number;
  ms: number;
}

export class CancelledError extends Error {
  constructor() {
    super("Cancelled");
    this.name = "CancelledError";
  }
}

export interface EngineHooks {
  /** Progress callback: stage that is starting. */
  onStage?: (stage: Stage) => void;
  /** Awaited between stages. Throw CancelledError (or reject) to abort the run. */
  checkpoint?: () => Promise<void>;
}
