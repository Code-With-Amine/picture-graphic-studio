/**
 * The preview studio's document: the items placed on the customer's photo, with
 * undo/redo. Pure and serialisable (images live outside, keyed by `artworkKey`),
 * so it is easy to test and to reason about.
 *
 * History model
 *  - Discrete edits (add, delete, duplicate, resize buttons…) push one undo step.
 *  - Continuous edits (dragging a handle, moving a slider) are wrapped in
 *    `gestureStart` / `gestureEnd`; everything in between collapses into ONE step.
 *  - Selecting an item never creates an undo step.
 */

import { uuid } from "../uuid";
import { quadWidth, translateQuad, type Quad } from "./geometry";

export type ItemType = "poster" | "sticker";

export interface SceneItem {
  id: string;
  type: ItemType;
  /** Catalogue product, or null for an image the visitor brought along. */
  productId: string | null;
  variantId: string | null;
  label: string;
  /** Key of the artwork image in the studio's image registry (its URL). */
  artworkKey: string;
  /** Artwork width ÷ height. */
  aspect: number;
  quad: Quad;
  hidden: boolean;
}

export interface SceneSettings {
  /** 0–1: how strongly the room's light and colour are applied to the artwork. */
  lighting: number;
  /** 0–1: strength of the cast shadows. */
  shadow: number;
  /** 0–1: camera grain/softness matched to the photo. */
  realism: number;
  /** Direction the light comes FROM in degrees (0 = right, 90 = below…); null = estimated from the photo. */
  lightAngleDeg: number | null;
  /** Photo pixels per millimetre at the wall, once the customer has measured something. */
  pxPerMm: number | null;
}

export interface Scene {
  items: SceneItem[];
  selectedId: string | null;
  settings: SceneSettings;
}

export interface SceneState {
  scene: Scene;
  past: Scene[];
  future: Scene[];
  /** Snapshot taken when the current continuous edit began. */
  gestureBase: Scene | null;
}

export const DEFAULT_SETTINGS: SceneSettings = {
  lighting: 0.8,
  shadow: 0.6,
  realism: 0.5,
  lightAngleDeg: null,
  pxPerMm: null,
};

export const MAX_HISTORY = 100;
export const MAX_ITEMS = 12;

export const emptyScene = (): Scene => ({ items: [], selectedId: null, settings: { ...DEFAULT_SETTINGS } });

/** Random id for a scene item (works in plain-http contexts too). */
export const newId = (): string => uuid();

export function initialState(scene: Scene = emptyScene()): SceneState {
  return { scene, past: [], future: [], gestureBase: null };
}

export type SceneAction =
  | { type: "reset"; keepSettings?: boolean }
  | { type: "add"; item: SceneItem }
  | { type: "remove"; id: string }
  | { type: "duplicate"; id: string; newId: string }
  | { type: "select"; id: string | null }
  | { type: "setQuad"; id: string; quad: Quad }
  | { type: "patchItem"; id: string; patch: Partial<Pick<SceneItem, "variantId" | "label" | "hidden" | "type">> }
  | { type: "reorder"; id: string; to: "forward" | "back" | "front" | "back-most" }
  | { type: "settings"; patch: Partial<SceneSettings> }
  | { type: "gestureStart" }
  | { type: "gestureEnd" }
  | { type: "undo" }
  | { type: "redo" };

/** Applies an edit that should be undoable (collapsed into the open gesture, if any). */
function commit(state: SceneState, next: Scene): SceneState {
  if (next === state.scene) return state;
  if (state.gestureBase) return { ...state, scene: next };
  return { ...state, scene: next, past: [...state.past, state.scene].slice(-MAX_HISTORY), future: [] };
}

const sameDocument = (a: Scene, b: Scene) => a.items === b.items && a.settings === b.settings;

/** After undo/redo the selection must still point at an existing item. */
const validSelection = (scene: Scene): Scene =>
  scene.selectedId && !scene.items.some((i) => i.id === scene.selectedId) ? { ...scene, selectedId: null } : scene;

export function sceneReducer(state: SceneState, action: SceneAction): SceneState {
  const { scene } = state;
  switch (action.type) {
    case "reset":
      return initialState(
        action.keepSettings ? { ...emptyScene(), settings: { ...scene.settings, lightAngleDeg: null, pxPerMm: null } } : emptyScene(),
      );

    case "add": {
      if (scene.items.length >= MAX_ITEMS) return state;
      return commit(state, { ...scene, items: [...scene.items, action.item], selectedId: action.item.id });
    }

    case "remove": {
      const index = scene.items.findIndex((i) => i.id === action.id);
      if (index < 0) return state;
      const items = scene.items.filter((i) => i.id !== action.id);
      const selectedId = scene.selectedId === action.id ? (items[Math.min(index, items.length - 1)]?.id ?? null) : scene.selectedId;
      return commit(state, { ...scene, items, selectedId });
    }

    case "duplicate": {
      const source = scene.items.find((i) => i.id === action.id);
      if (!source || scene.items.length >= MAX_ITEMS) return state;
      const offset = Math.max(12, quadWidth(source.quad) * 0.08);
      const copy: SceneItem = { ...source, id: action.newId, quad: translateQuad(source.quad, offset, offset) };
      const at = scene.items.indexOf(source);
      const items = [...scene.items.slice(0, at + 1), copy, ...scene.items.slice(at + 1)];
      return commit(state, { ...scene, items, selectedId: copy.id });
    }

    case "select":
      if (scene.selectedId === action.id) return state;
      if (action.id !== null && !scene.items.some((i) => i.id === action.id)) return state;
      return { ...state, scene: { ...scene, selectedId: action.id } };

    case "setQuad": {
      let changed = false;
      const items = scene.items.map((i) => {
        if (i.id !== action.id || i.quad === action.quad) return i;
        changed = true;
        return { ...i, quad: action.quad };
      });
      return changed ? commit(state, { ...scene, items }) : state;
    }

    case "patchItem": {
      let changed = false;
      const items = scene.items.map((i) => {
        if (i.id !== action.id) return i;
        const keys = Object.keys(action.patch) as (keyof typeof action.patch)[];
        if (keys.every((k) => i[k] === action.patch[k])) return i;
        changed = true;
        return { ...i, ...action.patch };
      });
      return changed ? commit(state, { ...scene, items }) : state;
    }

    case "reorder": {
      const from = scene.items.findIndex((i) => i.id === action.id);
      if (from < 0) return state;
      const last = scene.items.length - 1;
      const to =
        action.to === "forward" ? Math.min(last, from + 1) : action.to === "back" ? Math.max(0, from - 1) : action.to === "front" ? last : 0;
      if (to === from) return state;
      const items = [...scene.items];
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
      return commit(state, { ...scene, items });
    }

    case "settings": {
      const keys = Object.keys(action.patch) as (keyof SceneSettings)[];
      if (keys.every((k) => scene.settings[k] === action.patch[k])) return state;
      return commit(state, { ...scene, settings: { ...scene.settings, ...action.patch } });
    }

    case "gestureStart":
      return state.gestureBase ? state : { ...state, gestureBase: scene };

    case "gestureEnd": {
      const base = state.gestureBase;
      if (!base) return state;
      if (sameDocument(base, scene)) return { ...state, gestureBase: null };
      return { ...state, gestureBase: null, past: [...state.past, base].slice(-MAX_HISTORY), future: [] };
    }

    case "undo": {
      // An unfinished gesture is closed first so undo never leaves half an edit behind.
      const closed = sceneReducer(state, { type: "gestureEnd" });
      const previous = closed.past[closed.past.length - 1];
      if (!previous) return closed;
      return {
        scene: validSelection({ ...previous, selectedId: previous.selectedId }),
        past: closed.past.slice(0, -1),
        future: [closed.scene, ...closed.future],
        gestureBase: null,
      };
    }

    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        scene: validSelection(next),
        past: [...state.past, state.scene].slice(-MAX_HISTORY),
        future: state.future.slice(1),
        gestureBase: null,
      };
    }
  }
}

export const canUndo = (s: SceneState) => s.past.length > 0 || (s.gestureBase !== null && !sameDocument(s.gestureBase, s.scene));
export const canRedo = (s: SceneState) => s.future.length > 0;
export const selectedItem = (scene: Scene): SceneItem | null => scene.items.find((i) => i.id === scene.selectedId) ?? null;
