"use client";
/**
 * Talks to the print worker. One worker serves the whole admin session; a request is a promise, long ones
 * report progress, and a worker that dies rejects what was waiting for it and is replaced on the next call.
 */
import type { OpName, WorkerOps, WorkerReply, WorkerRequest } from "./protocol";

interface Pending {
  resolve: (value: never) => void;
  reject: (error: Error) => void;
  progress?: (message: string) => void;
}

export interface PrintWorkerClient {
  call<K extends OpName>(op: K, payload: WorkerOps[K]["in"], options?: { transfer?: Transferable[]; onProgress?: (message: string) => void }): Promise<WorkerOps[K]["out"]>;
  /** Stops whatever is running (the next call starts a fresh worker). */
  cancel(reason?: string): void;
  dispose(): void;
}

export function createPrintWorker(): PrintWorkerClient {
  let worker: Worker | null = null;
  let seq = 0;
  const pending = new Map<number, Pending>();

  const failAll = (message: string) => {
    for (const p of pending.values()) p.reject(new Error(message));
    pending.clear();
  };

  const ensure = () => {
    if (worker) return worker;
    const w = new Worker(new URL("./print.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const m = e.data;
      const p = pending.get(m.id);
      if (!p) return;
      if ("progress" in m) {
        p.progress?.(m.progress);
        return;
      }
      pending.delete(m.id);
      if (m.ok) p.resolve(m.result as never);
      else p.reject(Object.assign(new Error(m.error), { code: m.code }));
    };
    w.onerror = (e) => {
      e.preventDefault();
      w.terminate();
      if (worker === w) worker = null;
      failAll("The print engine stopped unexpectedly. Try again; if it keeps happening, use a smaller picture.");
    };
    worker = w;
    return w;
  };

  return {
    call(op, payload, options) {
      return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve: resolve as (v: never) => void, reject, progress: options?.onProgress });
        try {
          ensure().postMessage({ id, op, payload } as WorkerRequest, options?.transfer ?? []);
        } catch (e) {
          pending.delete(id);
          reject(e instanceof Error ? e : new Error("The print engine could not start."));
        }
      });
    },
    cancel(reason = "Cancelled") {
      worker?.terminate();
      worker = null;
      failAll(reason);
    },
    dispose() {
      worker?.terminate();
      worker = null;
      failAll("Closed");
    },
  };
}

let shared: PrintWorkerClient | null = null;
/** The session-wide client. */
export function printWorker(): PrintWorkerClient {
  shared ??= createPrintWorker();
  return shared;
}
