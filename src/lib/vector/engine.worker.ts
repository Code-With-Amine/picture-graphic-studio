/// <reference lib="webworker" />
/**
 * The engine's home in the browser: one long-lived worker per studio.
 *
 *   load  — decode the file once (EXIF, colour profile, size cap) and analyse it.
 *   run   — vectorize with the given settings. The decoded picture and every intermediate result are
 *           kept (EngineCache), so a geometry slider only redoes the curve fitting.
 *
 * A newer message supersedes an older one: the running job notices at its next checkpoint and stops,
 * so dragging a slider never queues up stale work.
 */
import { analyzeImage } from "./analyze";
import { runClassicEngine } from "./classic";
import { DecodeError, decodeToBase } from "./decode";
import { createEngineCache, runStudioEngine, type EngineCache } from "./engine";
import type { ErrorCode, WorkerIn, WorkerOut } from "./protocol";
import { CancelledError, type Analysis, type BaseImage, type EngineHooks, type Stage } from "./types";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: WorkerOut) => ctx.postMessage(m);

let base: BaseImage | null = null;
let analysis: Analysis | null = null;
let cache: EngineCache = createEngineCache();
let currentLoad = 0;
/** Id of the newest request. Anything older is stale. */
let latest = 0;

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function describe(e: unknown): { code: ErrorCode; message: string } {
  if (e instanceof DecodeError) return { code: e.code, message: e.message };
  if (e instanceof RangeError) return { code: "memory", message: "This picture is too complex for the memory available. Lower the detail level, crop it, or use a smaller copy." };
  return { code: "engine", message: e instanceof Error && e.message ? e.message : "Something went wrong while processing." };
}

async function load(id: number, file: Blob) {
  latest = id;
  base = null;
  analysis = null;
  cache = createEngineCache();
  const t0 = performance.now();
  try {
    post({ type: "stage", id, stage: "decode" });
    const decoded = await decodeToBase(file);
    if (latest !== id) return;
    await tick();
    post({ type: "stage", id, stage: "analyze" });
    const a = analyzeImage(decoded);
    if (latest !== id) return;
    base = decoded;
    analysis = a;
    currentLoad = id;
    post({
      type: "loaded",
      id,
      info: { width: decoded.width, height: decoded.height, nativeWidth: decoded.nativeWidth, nativeHeight: decoded.nativeHeight, analysis: a, ms: Math.round(performance.now() - t0) },
    });
  } catch (e) {
    if (latest !== id) return;
    post({ type: "error", id, ...describe(e) });
  }
}

async function run(id: number, loadId: number, settings: Parameters<typeof runStudioEngine>[1]) {
  latest = id;
  if (!base || loadId !== currentLoad) return; // belongs to a picture that has been replaced
  const hooks: EngineHooks = {
    onStage: (stage: Stage) => {
      if (latest === id) post({ type: "stage", id, stage });
    },
    checkpoint: async () => {
      await tick(); // lets newer messages in
      if (latest !== id) throw new CancelledError();
    },
  };
  try {
    const result = settings.engine === "classic" ? await runClassicEngine(base, settings, hooks) : await runStudioEngine(base, settings, { analysis, cache, hooks });
    if (latest !== id) return;
    if (result.stats.shapes === 0) {
      post({ type: "error", id, code: "empty", message: "No shapes were found. The picture may be blank or fully transparent." });
      return;
    }
    post({ type: "result", id, loadId, result });
  } catch (e) {
    if (e instanceof CancelledError || latest !== id) return;
    post({ type: "error", id, ...describe(e) });
  }
}

ctx.onmessage = (e: MessageEvent<WorkerIn>) => {
  const m = e.data;
  if (m.type === "load") void load(m.id, m.file);
  else if (m.type === "run") void run(m.id, m.loadId, m.settings);
};
