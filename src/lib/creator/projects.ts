/**
 * Projects: a saved studio session (the picture, the choices made, the canvas).
 *
 * This is the integration boundary for StreamSphere's future community features — saving to an
 * account, a portfolio, publishing, a marketplace. The studio only ever talks to `ProjectStore`;
 * today that is `localProjectStore` (IndexedDB, on this device only, nothing uploaded). A cloud store
 * would implement the same interface and be passed in where `localProjectStore` is used.
 */
import type { FrameOptions } from "../svg/frame";
import type { CropRect } from "./crop";
import type { PresetId, VectorSettings } from "../vector/types";

export interface CreatorProject {
  schema: 1;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  /** Facts about the stored picture (the file itself is kept separately). */
  source: { name: string; type: string; width: number; height: number; bytes: number };
  /** The part of the stored picture that was kept, or null for all of it. */
  crop: CropRect | null;
  /** null = "Auto" (follow the detected artwork type). */
  presetId: PresetId | null;
  /** Controls changed on top of the preset. */
  overrides: Partial<VectorSettings>;
  frame: FrameOptions;
  /** Small preview of the result (PNG). */
  thumb: Blob | null;
  summary: { shapes: number; colors: number; kind: string } | null;
}

export interface ProjectStore {
  /** Newest first, without the source pictures. */
  list(): Promise<CreatorProject[]>;
  load(id: string): Promise<{ project: CreatorProject; file: File } | null>;
  /** `file` is stored when given (a new project, or a cropped replacement). */
  save(project: CreatorProject, file?: Blob): Promise<void>;
  remove(id: string): Promise<void>;
}

const DB_NAME = "streamsphere-creator";
const KEEP = 12;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Storage is not available in this browser."));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("projects", { keyPath: "id" });
      req.result.createObjectStore("sources");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Storage could not be opened."));
  });
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Storage was full or blocked."));
  });
}

export const localProjectStore: ProjectStore = {
  async list() {
    const db = await open();
    try {
      const all = (await done(db.transaction("projects").objectStore("projects").getAll())) as CreatorProject[];
      return all.sort((a, b) => b.updatedAt - a.updatedAt);
    } finally {
      db.close();
    }
  },

  async load(id) {
    const db = await open();
    try {
      const tx = db.transaction(["projects", "sources"]);
      const [project, blob] = await Promise.all([done(tx.objectStore("projects").get(id)) as Promise<CreatorProject | undefined>, done(tx.objectStore("sources").get(id)) as Promise<Blob | undefined>]);
      if (!project || !blob) return null;
      return { project, file: new File([blob], project.source.name, { type: project.source.type }) };
    } finally {
      db.close();
    }
  },

  async save(project, file) {
    const db = await open();
    try {
      const tx = db.transaction(["projects", "sources"], "readwrite");
      tx.objectStore("projects").put(project);
      if (file) tx.objectStore("sources").put(file, project.id);
      await finished(tx);

      // keep only the newest few
      const all = (await done(db.transaction("projects").objectStore("projects").getAll())) as CreatorProject[];
      const stale = all.sort((a, b) => b.updatedAt - a.updatedAt).slice(KEEP);
      if (stale.length) {
        const t2 = db.transaction(["projects", "sources"], "readwrite");
        for (const p of stale) {
          t2.objectStore("projects").delete(p.id);
          t2.objectStore("sources").delete(p.id);
        }
        await finished(t2);
      }
    } finally {
      db.close();
    }
  },

  async remove(id) {
    const db = await open();
    try {
      const tx = db.transaction(["projects", "sources"], "readwrite");
      tx.objectStore("projects").delete(id);
      tx.objectStore("sources").delete(id);
      await finished(tx);
    } finally {
      db.close();
    }
  },
};
