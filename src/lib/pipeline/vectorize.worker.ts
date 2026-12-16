/// <reference lib="webworker" />
import { vectorize, workingSize } from "./core";
import type { WorkerRequest, WorkerResponse, Stage } from "./types";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(msg: WorkerResponse) {
  ctx.postMessage(msg);
}

/** Upscale in ≤2× steps with high-quality smoothing — avoids blocky/aliased intermediates. */
function resample(bitmap: ImageBitmap, targetW: number, targetH: number): ImageData {
  let cur: OffscreenCanvas | ImageBitmap = bitmap;
  let cw = bitmap.width;
  let ch = bitmap.height;
  while (cw !== targetW || ch !== targetH) {
    const nw = targetW > cw ? Math.min(targetW, cw * 2) : targetW;
    const nh = targetH > ch ? Math.min(targetH, ch * 2) : targetH;
    const c = new OffscreenCanvas(nw, nh);
    const g = c.getContext("2d");
    if (!g) throw new Error("Canvas 2D is not available in this browser.");
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(cur, 0, 0, nw, nh);
    cur = c;
    cw = nw;
    ch = nh;
  }
  const final = cur instanceof OffscreenCanvas ? cur : (() => {
    const c = new OffscreenCanvas(cw, ch);
    c.getContext("2d")!.drawImage(cur, 0, 0);
    return c;
  })();
  return final.getContext("2d")!.getImageData(0, 0, cw, ch);
}

ctx.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { jobId, file, settings } = e.data;
  const t0 = performance.now();
  const stage = (s: Stage) => post({ type: "progress", jobId, stage: s });
  try {
    stage("decode");
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("This file couldn't be decoded. Try PNG, JPEG, WebP, GIF or BMP.");
    }

    stage("resample");
    const { width, height, scale } = workingSize(bitmap.width, bitmap.height, settings.detail);
    const imageData = resample(bitmap, width, height);
    const sourceWidth = bitmap.width;
    const sourceHeight = bitmap.height;
    bitmap.close();

    const out = vectorize(
      { width, height, data: imageData.data },
      settings,
      scale,
      (s) => stage(s),
    );

    if (out.pathCount === 0) {
      throw new Error("No shapes were found — the image may be fully transparent.");
    }

    post({
      type: "result",
      jobId,
      result: {
        ...out,
        width,
        height,
        sourceWidth,
        sourceHeight,
        ms: Math.round(performance.now() - t0),
      },
    });
  } catch (err) {
    post({
      type: "error",
      jobId,
      message: err instanceof Error ? err.message : "Something went wrong while processing.",
    });
  }
};
