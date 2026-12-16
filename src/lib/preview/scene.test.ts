import { describe, expect, it } from "vitest";
import { quadFromRect, quadWidth } from "./geometry";
import {
  MAX_HISTORY,
  MAX_ITEMS,
  canRedo,
  canUndo,
  initialState,
  newId,
  sceneReducer,
  selectedItem,
  type SceneAction,
  type SceneItem,
  type SceneState,
} from "./scene";

const item = (id: string, x = 100): SceneItem => ({
  id,
  type: "poster",
  productId: "p1",
  variantId: "v1",
  label: `Poster ${id}`,
  artworkKey: "https://example.test/a.webp",
  aspect: 0.75,
  quad: quadFromRect(x, 100, 150, 200),
  hidden: false,
});

const run = (actions: SceneAction[], from: SceneState = initialState()) => actions.reduce(sceneReducer, from);

describe("adding, selecting and removing", () => {
  it("selects the item it adds and can remove it again", () => {
    let s = run([{ type: "add", item: item("a") }]);
    expect(s.scene.items).toHaveLength(1);
    expect(s.scene.selectedId).toBe("a");
    s = run([{ type: "remove", id: "a" }], s);
    expect(s.scene.items).toHaveLength(0);
    expect(s.scene.selectedId).toBeNull();
  });

  it("selects a neighbour after deleting the selected item", () => {
    const s = run([
      { type: "add", item: item("a") },
      { type: "add", item: item("b") },
      { type: "add", item: item("c") },
      { type: "select", id: "b" },
      { type: "remove", id: "b" },
    ]);
    expect(s.scene.items.map((i) => i.id)).toEqual(["a", "c"]);
    expect(s.scene.selectedId).toBe("c");
  });

  it("ignores selecting an unknown id and caps the number of items", () => {
    let s = run([{ type: "add", item: item("a") }]);
    s = run([{ type: "select", id: "ghost" }], s);
    expect(s.scene.selectedId).toBe("a");
    for (let i = 0; i < MAX_ITEMS + 3; i++) s = run([{ type: "add", item: item(`x${i}`) }], s);
    expect(s.scene.items.length).toBe(MAX_ITEMS);
  });

  it("duplicates next to the original, offset, and selects the copy", () => {
    const s = run([
      { type: "add", item: item("a") },
      { type: "add", item: item("z", 400) },
      { type: "duplicate", id: "a", newId: "a2" },
    ]);
    expect(s.scene.items.map((i) => i.id)).toEqual(["a", "a2", "z"]);
    const [orig, copy] = s.scene.items;
    expect(copy.quad[0].x).toBeGreaterThan(orig.quad[0].x);
    expect(quadWidth(copy.quad)).toBeCloseTo(quadWidth(orig.quad), 6);
    expect(s.scene.selectedId).toBe("a2");
  });
});

describe("undo and redo", () => {
  it("steps back and forth through discrete edits", () => {
    let s = run([
      { type: "add", item: item("a") },
      { type: "add", item: item("b") },
    ]);
    expect(canUndo(s)).toBe(true);
    s = run([{ type: "undo" }], s);
    expect(s.scene.items.map((i) => i.id)).toEqual(["a"]);
    expect(canRedo(s)).toBe(true);
    s = run([{ type: "redo" }], s);
    expect(s.scene.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(canRedo(s)).toBe(false);
  });

  it("drops the redo branch after a new edit", () => {
    let s = run([{ type: "add", item: item("a") }, { type: "add", item: item("b") }, { type: "undo" }]);
    s = run([{ type: "add", item: item("c") }], s);
    expect(canRedo(s)).toBe(false);
    expect(s.scene.items.map((i) => i.id)).toEqual(["a", "c"]);
  });

  it("collapses a whole drag into a single undo step", () => {
    let s = run([{ type: "add", item: item("a") }]);
    const start = s.scene.items[0].quad;
    const stepsBefore = s.past.length;
    s = run([{ type: "gestureStart" }], s);
    for (let i = 1; i <= 30; i++) s = run([{ type: "setQuad", id: "a", quad: quadFromRect(100 + i, 100 + i, 150, 200) }], s);
    s = run([{ type: "gestureEnd" }], s);
    // thirty pointer-move updates, exactly one new undo step
    expect(s.past).toHaveLength(stepsBefore + 1);
    expect(s.scene.items[0].quad[0].x).toBe(130);
    s = run([{ type: "undo" }], s);
    expect(s.scene.items[0].quad).toEqual(start);
    s = run([{ type: "redo" }], s);
    expect(s.scene.items[0].quad[0].x).toBe(130);
  });

  it("does not create a step for a gesture that changed nothing", () => {
    let s = run([{ type: "add", item: item("a") }]);
    const before = s.past.length;
    s = run([{ type: "gestureStart" }, { type: "gestureEnd" }], s);
    expect(s.past.length).toBe(before);
  });

  it("closes an open gesture when undoing", () => {
    let s = run([{ type: "add", item: item("a") }, { type: "gestureStart" }]);
    s = run([{ type: "setQuad", id: "a", quad: quadFromRect(300, 300, 150, 200) }], s);
    expect(canUndo(s)).toBe(true);
    s = run([{ type: "undo" }], s);
    expect(s.gestureBase).toBeNull();
    expect(s.scene.items[0].quad[0].x).toBe(100);
  });

  it("keeps selection valid after undoing an add", () => {
    let s = run([{ type: "add", item: item("a") }, { type: "add", item: item("b") }]);
    s = run([{ type: "undo" }], s);
    expect(selectedItem(s.scene)?.id).toBe("a");
    s = run([{ type: "undo" }], s);
    expect(s.scene.selectedId).toBeNull();
  });

  it("bounds the history", () => {
    let s = run([{ type: "add", item: item("a") }]);
    for (let i = 0; i < MAX_HISTORY + 20; i++) {
      s = run([{ type: "setQuad", id: "a", quad: quadFromRect(i, i, 150, 200) }], s);
    }
    expect(s.past.length).toBe(MAX_HISTORY);
  });

  it("selecting is not an undo step", () => {
    let s = run([{ type: "add", item: item("a") }, { type: "add", item: item("b") }]);
    const steps = s.past.length;
    s = run([{ type: "select", id: "a" }], s);
    expect(s.past.length).toBe(steps);
  });
});

describe("ordering, patches and settings", () => {
  it("re-orders items", () => {
    let s = run([{ type: "add", item: item("a") }, { type: "add", item: item("b") }, { type: "add", item: item("c") }]);
    s = run([{ type: "reorder", id: "a", to: "front" }], s);
    expect(s.scene.items.map((i) => i.id)).toEqual(["b", "c", "a"]);
    s = run([{ type: "reorder", id: "a", to: "back" }], s);
    expect(s.scene.items.map((i) => i.id)).toEqual(["b", "a", "c"]);
    s = run([{ type: "reorder", id: "c", to: "back-most" }], s);
    expect(s.scene.items.map((i) => i.id)).toEqual(["c", "b", "a"]);
  });

  it("patches an item and ignores no-ops", () => {
    let s = run([{ type: "add", item: item("a") }]);
    const steps = s.past.length;
    s = run([{ type: "patchItem", id: "a", patch: { variantId: "v1" } }], s);
    expect(s.past.length).toBe(steps);
    s = run([{ type: "patchItem", id: "a", patch: { variantId: "v2" } }], s);
    expect(s.scene.items[0].variantId).toBe("v2");
    expect(s.past.length).toBe(steps + 1);
  });

  it("switches an item between poster and sticker as one undoable step", () => {
    let s = run([{ type: "add", item: item("a") }]);
    const before = s.scene.items[0].type;
    const other = before === "poster" ? "sticker" : "poster";
    s = run([{ type: "patchItem", id: "a", patch: { type: other } }], s);
    expect(s.scene.items[0].type).toBe(other);
    s = run([{ type: "undo" }], s);
    expect(s.scene.items[0].type).toBe(before);
  });

  it("makes ids that are unique even without crypto.randomUUID", () => {
    const ids = new Set(Array.from({ length: 50 }, () => newId()));
    expect(ids.size).toBe(50);
  });

  it("changes settings with undo support, and reset clears the scene", () => {
    let s = run([{ type: "settings", patch: { shadow: 0.2 } }]);
    expect(s.scene.settings.shadow).toBe(0.2);
    s = run([{ type: "undo" }], s);
    expect(s.scene.settings.shadow).not.toBe(0.2);
    s = run([{ type: "add", item: item("a") }, { type: "settings", patch: { pxPerMm: 2 } }, { type: "reset", keepSettings: true }], s);
    expect(s.scene.items).toHaveLength(0);
    expect(s.scene.settings.pxPerMm).toBeNull();
    expect(canUndo(s)).toBe(false);
  });
});
