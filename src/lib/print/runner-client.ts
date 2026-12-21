"use client";
/** Connects the job runner to the real world: files come from a ProductionStore, heavy work from the print worker. */
import type { RunnerDeps } from "./job-runner";
import type { ProductionStore } from "./store";
import type { PrintWorkerClient } from "./worker/client";

export function createRunnerDeps(store: Pick<ProductionStore, "readFile">, worker: PrintWorkerClient, progress?: (message: string) => void): RunnerDeps {
  return {
    readFile: (path) => store.readFile(path),
    decode: async (blob) => {
      const r = await worker.call("decode", { blob });
      return { raster: r.raster, downscaled: r.downscaled };
    },
    outlines: (o) => worker.call("outlines", o),
    fingerprint: (o) => worker.call("fingerprint", o),
    sha256: (bytes) => {
      const copy = bytes.slice();
      return worker.call("sha256", { bytes: copy }, { transfer: [copy.buffer] });
    },
    progress,
  };
}
