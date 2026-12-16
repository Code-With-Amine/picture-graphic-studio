"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Stage, TraceResult, TraceSettings, WorkerResponse } from "./types";

type Status =
  | { kind: "idle" }
  | { kind: "working"; stage: Stage }
  | { kind: "done" }
  | { kind: "error"; message: string };

function spawn() {
  return new Worker(new URL("./vectorize.worker.ts", import.meta.url), { type: "module" });
}

/**
 * Runs the vectorizer in a Web Worker. Settings changes are debounced; if a
 * job is still running when a new one starts, the worker is terminated and
 * respawned so the UI never waits on stale work.
 */
export function useVectorizer(file: File | null, settings: TraceSettings, debounceMs = 350) {
  const workerRef = useRef<Worker | null>(null);
  const busyRef = useRef(false);
  const jobRef = useRef(0);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // Results are tagged with the file they came from, so a new upload never shows a stale graphic.
  const [tagged, setTagged] = useState<{ file: File; result: TraceResult } | null>(null);
  const fileRef = useRef<File | null>(file);
  useEffect(() => {
    fileRef.current = file;
  }, [file]);

  const handle = useCallback((e: MessageEvent<WorkerResponse>) => {
    const msg = e.data;
    if (msg.jobId !== jobRef.current) return; // stale
    if (msg.type === "progress") setStatus({ kind: "working", stage: msg.stage });
    else if (msg.type === "result") {
      busyRef.current = false;
      if (fileRef.current) setTagged({ file: fileRef.current, result: msg.result });
      setStatus({ kind: "done" });
    } else {
      busyRef.current = false;
      setStatus({ kind: "error", message: msg.message });
    }
  }, []);

  const getWorker = useCallback(() => {
    if (!workerRef.current) {
      const w = spawn();
      w.onmessage = handle;
      w.onerror = () => {
        busyRef.current = false;
        setStatus({ kind: "error", message: "The processing engine crashed. Try a smaller image or lower detail." });
        w.terminate();
        workerRef.current = null;
      };
      workerRef.current = w;
    }
    return workerRef.current;
  }, [handle]);

  const settingsKey = JSON.stringify(settings);

  useEffect(() => {
    if (!file) {
      jobRef.current++;
      return;
    }
    const t = setTimeout(() => {
      if (busyRef.current && workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      const jobId = ++jobRef.current;
      busyRef.current = true;
      setStatus({ kind: "working", stage: "decode" });
      getWorker().postMessage({ type: "trace", jobId, file, settings: JSON.parse(settingsKey) });
    }, debounceMs);
    return () => clearTimeout(t);
  }, [file, settingsKey, debounceMs, getWorker]);

  useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  return {
    status: file ? status : ({ kind: "idle" } as Status),
    result: tagged && tagged.file === file ? tagged.result : null,
  };
}
