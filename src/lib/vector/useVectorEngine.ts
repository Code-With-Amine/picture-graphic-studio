"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ErrorCode, LoadedInfo, WorkerIn, WorkerOut } from "./protocol";
import type { Stage, VectorResult, VectorSettings } from "./types";

export type EnginePhase = "idle" | "loading" | "ready" | "error";

export interface EngineError {
  code: ErrorCode;
  message: string;
}

export interface EngineState {
  phase: EnginePhase;
  /** Facts about the decoded picture (size, analysis). Present once phase is "ready". */
  info: LoadedInfo | null;
  /** The newest finished result for the current picture. Kept while a newer one is being computed. */
  result: VectorResult | null;
  /** A run is in flight. */
  running: boolean;
  stage: Stage | null;
  error: EngineError | null;
  /** Re-opens the file after a failure or a crashed worker. */
  retry: () => void;
}

/** Everything the hook knows about the picture that is currently open. `key` says which picture (and attempt) it belongs to. */
interface Slot {
  key: string | null;
  phase: EnginePhase;
  info: LoadedInfo | null;
  result: VectorResult | null;
  running: boolean;
  stage: Stage | null;
  error: EngineError | null;
}

const IDLE: Slot = { key: null, phase: "idle", info: null, result: null, running: false, stage: null, error: null };
const opening = (key: string): Slot => ({ ...IDLE, key, phase: "loading", stage: "decode" });

/** A small stable number for each File object, so "same picture" can be compared as a string. */
const fileIds = new WeakMap<object, number>();
let lastFileId = 0;
function fileId(f: object): number {
  let id = fileIds.get(f);
  if (id === undefined) {
    id = ++lastFileId;
    fileIds.set(f, id);
  }
  return id;
}

function spawn() {
  return new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
}

/**
 * Drives the engine worker. `file` is decoded once; every change of `settings` (debounced) starts a
 * run, and a run that is still going is superseded, never queued. Pass `settings = null` to hold
 * back the first run until the caller has chosen settings for this picture.
 *
 * `settings` may also be a function of what is known about the picture (its analysis, once ready), so
 * a caller can say "whatever the picture suggests, plus my changes" without waiting a render for it.
 *
 * Opening a different picture starts from a clean slate in the same render, so nothing from the
 * previous picture (its analysis, its result) is ever visible next to the new one.
 */
export type SettingsSource = VectorSettings | null | ((info: LoadedInfo | null) => VectorSettings | null);

export function useVectorEngine(file: File | Blob | null, settingsIn: SettingsSource, debounceMs = 220): EngineState {
  const workerRef = useRef<Worker | null>(null);
  const seq = useRef(0);
  const loadId = useRef(0);
  const runId = useRef(0);
  const [attempt, setAttempt] = useState(0);

  const key = file ? `${fileId(file)}:${attempt}` : null;
  const [slot, setSlot] = useState<Slot>(IDLE);
  if (slot.key !== key) setSlot(key ? opening(key) : IDLE);

  const send = useCallback((m: WorkerIn) => workerRef.current?.postMessage(m), []);

  // (Re)load the picture whenever it changes.
  useEffect(() => {
    if (!file || !key) {
      seq.current++;
      loadId.current = 0;
      runId.current = 0;
      return;
    }
    const patch = (p: Partial<Slot>) => setSlot((s) => (s.key === key ? { ...s, ...p } : s));
    const worker = spawn();
    workerRef.current = worker;
    const myLoad = ++seq.current;
    loadId.current = myLoad;
    runId.current = 0;

    worker.onmessage = (e: MessageEvent<WorkerOut>) => {
      const m = e.data;
      if (m.type === "stage") {
        if (m.id === runId.current || m.id === myLoad) patch({ stage: m.stage });
      } else if (m.type === "loaded") {
        if (m.id !== myLoad) return;
        patch({ info: m.info, phase: "ready", stage: null });
      } else if (m.type === "result") {
        if (m.id !== runId.current || m.loadId !== loadId.current) return;
        patch({ result: m.result, running: false, stage: null, error: null });
      } else if (m.type === "error") {
        if (m.id !== runId.current && m.id !== myLoad) return;
        // A failed load leaves nothing to work with; a failed run keeps the previous result on screen.
        patch({ running: false, stage: null, error: { code: m.code, message: m.message }, ...(m.id === myLoad ? { phase: "error" as const } : {}) });
      }
    };
    worker.onerror = () => {
      patch({ running: false, stage: null, phase: "error", error: { code: "engine", message: "The processing engine stopped unexpectedly. Try a smaller picture or a lower detail level." } });
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    worker.postMessage({ type: "load", id: myLoad, file } satisfies WorkerIn);

    return () => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
  }, [file, key]);

  // Run whenever the settings change (debounced), once the picture is ready.
  const settings = typeof settingsIn === "function" ? settingsIn(slot.info) : settingsIn;
  const settingsKey = settings ? JSON.stringify(settings) : null;
  const ready = slot.phase === "ready";
  useEffect(() => {
    if (!ready || settingsKey === null || !key) return;
    const t = setTimeout(() => {
      const id = ++seq.current;
      runId.current = id;
      setSlot((s) => (s.key === key ? { ...s, running: true, error: null } : s));
      send({ type: "run", id, loadId: loadId.current, settings: JSON.parse(settingsKey) as VectorSettings });
    }, debounceMs);
    return () => clearTimeout(t);
  }, [ready, key, settingsKey, debounceMs, send]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { phase: slot.phase, info: slot.info, result: slot.result, running: slot.running, stage: slot.stage, error: slot.error, retry };
}
