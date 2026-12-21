/// <reference lib="webworker" />
/**
 * The print worker. It owns no state beyond a loaded copy of OpenCV; every request is answered from
 * its payload alone, so the same input always gives the same output.
 */
import { analyzeAlpha } from "../alpha";
import { sha256Hex } from "../deflate";
import { grabCutBackground, type Cv } from "../grabcut";
import { buildJob } from "../job";
import { applyHints, composeMatte, DEFAULT_MATTE, estimateBackground, removeFlatBackground } from "../matte";
import { MAX_PRINT_PIXELS } from "../file";
import { encodePng } from "../png";
import { outlineFingerprint, prepareSticker } from "../prepare";
import { buildStickerOutlines } from "../sticker";
import type { Raster } from "../types";
import type { GrabCutReply, MatteReply, OpName, WorkerOps, WorkerReply, WorkerRequest } from "./protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;

// ---------------------------------------------------------------------------------------------
// decoding
// ---------------------------------------------------------------------------------------------

async function decode({ blob, maxPixels = MAX_PRINT_PIXELS }: WorkerOps["decode"]["in"]): Promise<WorkerOps["decode"]["out"]> {
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "default" });
  try {
    const nativeWidth = bitmap.width;
    const nativeHeight = bitmap.height;
    const k = Math.min(1, Math.sqrt(maxPixels / (nativeWidth * nativeHeight)));
    const width = Math.max(1, Math.round(nativeWidth * k));
    const height = Math.max(1, Math.round(nativeHeight * k));
    const canvas = new OffscreenCanvas(width, height);
    const g = canvas.getContext("2d", { willReadFrequently: true })!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bitmap, 0, 0, width, height);
    const px = g.getImageData(0, 0, width, height);
    return { raster: { width, height, data: px.data }, nativeWidth, nativeHeight, downscaled: k < 1 };
  } finally {
    bitmap.close();
  }
}

// ---------------------------------------------------------------------------------------------
// OpenCV (for the smart cut-out), loaded from our own origin on first use
// ---------------------------------------------------------------------------------------------

let cvPromise: Promise<Cv> | null = null;

function loadCv(): Promise<Cv> {
  cvPromise ??= (async () => {
    const res = await fetch("/vendor/opencv.js");
    if (!res.ok) throw new Error("The smart cut-out engine could not be loaded.");
    const source = await res.text();
    // The library is a classic script. A module worker cannot importScripts, so it is run in the global scope.
    (0, eval)(source);
    let cv = (globalThis as unknown as { cv: unknown }).cv as (Cv & { then?: unknown; onRuntimeInitialized?: () => void }) | undefined;
    if (!cv) throw new Error("The smart cut-out engine did not start.");
    if (typeof cv.then === "function") cv = (await (cv as unknown as Promise<Cv>)) as Cv & { then?: unknown };
    else if (!("Mat" in cv)) await new Promise<void>((resolve) => ((cv as { onRuntimeInitialized?: () => void }).onRuntimeInitialized = () => resolve()));
    return cv as Cv;
  })().catch((e: unknown) => {
    cvPromise = null;
    throw e;
  });
  return cvPromise;
}

const removedShare = (r: Raster) => {
  let n = 0;
  for (let i = 3; i < r.data.length; i += 4) if (r.data[i] < 128) n++;
  return n / (r.width * r.height);
};

// ---------------------------------------------------------------------------------------------
// request handlers
// ---------------------------------------------------------------------------------------------

type Handlers = { [K in OpName]: (payload: WorkerOps[K]["in"], progress: (message: string) => void) => Promise<WorkerOps[K]["out"]> | WorkerOps[K]["out"] };

const handlers: Handlers = {
  ping: () => "pong",
  decode,
  alpha: ({ raster, threshold }) => analyzeAlpha(raster, threshold),
  matte: ({ raster, options, hints }) => {
    const r = removeFlatBackground(raster, { ...options, hints: hints ?? null });
    const out: MatteReply = {
      raster: r.raster,
      uniformity: r.uniformity,
      edgeContrast: r.edgeContrast,
      removedFraction: r.removedFraction,
      confidence: r.confidence,
      recommendation: r.recommendation,
      clusters: r.clusters,
      notes: r.notes,
    };
    return out;
  },
  grabcut: async ({ raster, hints, maxSide, iterations }, progress) => {
    progress("Loading the smart cut-out engine…");
    const cv = await loadCv();
    progress("Separating the subject from the backdrop…");
    const result = grabCutBackground(cv, raster, { hints: hints ?? null, ...(maxSide ? { maxSide } : {}), ...(iterations ? { iterations } : {}) });
    const { clusters } = estimateBackground(raster);
    let cut = composeMatte(raster, result.backgroundMask, clusters, { ...DEFAULT_MATTE, hints: hints ?? null }).raster;
    if (hints) cut = applyHints(cut, hints);
    const out: GrabCutReply = { raster: cut, subjectFraction: result.subjectFraction, removedFraction: removedShare(cut) };
    return out;
  },
  prepareSticker: (input) => prepareSticker(input),
  outlines: ({ raster, widthMm, heightMm, config, keepoutMm }) => buildStickerOutlines(raster, widthMm, heightMm, config, { keepoutMm }),
  encodePng: ({ raster, dpi }) => encodePng(raster, dpi ? { dpi } : {}),
  sha256: ({ bytes }) => sha256Hex(bytes),
  fingerprint: (o) => outlineFingerprint(o),
  buildJob: (input, progress) => buildJob(input, progress),
};

/** Every ArrayBuffer in a result, so it is moved instead of copied. */
function transferables(value: unknown, into = new Set<ArrayBuffer>(), depth = 0): ArrayBuffer[] {
  if (!value || typeof value !== "object" || depth > 6) return [...into];
  if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer) into.add(value.buffer);
  } else if (Array.isArray(value)) {
    for (const v of value) transferables(v, into, depth + 1);
  } else if (!(value instanceof Blob) && !(value instanceof ArrayBuffer)) {
    for (const v of Object.values(value)) transferables(v, into, depth + 1);
  }
  return [...into];
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, op, payload } = event.data;
  const reply = (m: WorkerReply, transfer: Transferable[] = []) => scope.postMessage(m, transfer);
  try {
    const handler = handlers[op] as (p: unknown, progress: (m: string) => void) => unknown;
    if (!handler) throw new Error(`Unknown request: ${String(op)}`);
    const result = await handler(payload, (progress) => reply({ id, progress }));
    reply({ id, ok: true, result }, transferables(result));
  } catch (e) {
    const err = e as Error & { code?: string };
    reply({ id, ok: false, error: err.message || "The request failed.", code: err.code });
  }
};
