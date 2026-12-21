/**
 * Messages between the admin screens and the print worker. Everything that is slow (decoding a large
 * picture, cutting out a background, tracing the outline, laying out sheets, writing PDFs) runs in the
 * worker so the admin stays responsive. Every message is plain data, so it can be structured-cloned.
 */
import type { AlphaAnalysis } from "../alpha";
import type { JobInput, JobOutput } from "../job";
import type { MatteOptions, BackgroundCluster } from "../matte";
import type { StickerPrepInput, StickerPrepResult } from "../prepare";
import type { StickerOutlines } from "../sticker";
import type { Raster, StickerConfig } from "../types";

export interface DecodeResult {
  raster: Raster;
  nativeWidth: number;
  nativeHeight: number;
  /** The picture was reduced to stay under the pixel limit. */
  downscaled: boolean;
}

export interface MatteRequest {
  raster: Raster;
  options?: Partial<Omit<MatteOptions, "hints">>;
  hints?: Uint8Array | null;
}

export interface MatteReply {
  raster: Raster;
  uniformity: number;
  edgeContrast: number;
  removedFraction: number;
  confidence: number;
  recommendation: "good" | "review" | "complex";
  clusters: BackgroundCluster[];
  notes: string[];
}

export interface GrabCutRequest {
  raster: Raster;
  hints?: Uint8Array | null;
  maxSide?: number;
  iterations?: number;
}

export interface GrabCutReply {
  raster: Raster;
  subjectFraction: number;
  removedFraction: number;
}

export interface WorkerOps {
  decode: { in: { blob: Blob; maxPixels?: number }; out: DecodeResult };
  alpha: { in: { raster: Raster; threshold?: number }; out: AlphaAnalysis };
  matte: { in: MatteRequest; out: MatteReply };
  grabcut: { in: GrabCutRequest; out: GrabCutReply };
  prepareSticker: { in: StickerPrepInput; out: StickerPrepResult };
  /** The cut path of a picture that is already prepared (no cleaning, no trimming): what an order rebuilds. */
  outlines: { in: { raster: Raster; widthMm: number; heightMm: number; config: StickerConfig; keepoutMm: number }; out: StickerOutlines };
  encodePng: { in: { raster: Raster; dpi?: number }; out: Uint8Array };
  sha256: { in: { bytes: Uint8Array }; out: string };
  fingerprint: { in: Pick<StickerPrepResult["outlines"], "cutlineFlat" | "widthMm" | "heightMm">; out: string };
  buildJob: { in: JobInput; out: JobOutput };
  ping: { in: null; out: "pong" };
}
export type OpName = keyof WorkerOps;

export type WorkerRequest = { [K in OpName]: { id: number; op: K; payload: WorkerOps[K]["in"] } }[OpName];

export type WorkerReply =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string; code?: string }
  | { id: number; progress: string };
