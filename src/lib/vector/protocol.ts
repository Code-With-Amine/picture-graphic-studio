/** Messages between the UI thread and the engine worker. */
import type { Analysis, Stage, VectorResult, VectorSettings } from "./types";

export type WorkerIn =
  | { type: "load"; id: number; file: Blob }
  | { type: "run"; id: number; loadId: number; settings: VectorSettings };

export type ErrorCode = "decode" | "too-large" | "empty" | "engine" | "memory";

export interface LoadedInfo {
  /** Size of the decoded working copy (≤ ~4 MP). */
  width: number;
  height: number;
  /** Size of the file's picture. */
  nativeWidth: number;
  nativeHeight: number;
  analysis: Analysis;
  /** ms spent decoding + analysing */
  ms: number;
}

export type WorkerOut =
  | { type: "stage"; id: number; stage: Stage }
  | { type: "loaded"; id: number; info: LoadedInfo }
  | { type: "result"; id: number; loadId: number; result: VectorResult }
  | { type: "error"; id: number; code: ErrorCode; message: string };
