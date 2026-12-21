import { beforeAll, describe, expect, it } from "vitest";
import { planSheets, verifyPlan, type PlanDesign, type PlanOptions } from "@/lib/print/plan";
import { buildStickerOutlines } from "@/lib/print/sticker";
import { DEFAULT_STICKER_CONFIG, type StickerConfig } from "@/lib/print/types";
import { barArt, characterArt, circleArt, starArt } from "./fixtures";
import type { Rgba } from "../vector/harness";

const KEEPOUT = 1.5;
const OPTS: PlanOptions = { marginMm: 10, minSpacingMm: 3, keepoutMm: KEEPOUT, rotations: [0, 90, 180, 270] };

function design(id: string, art: Rgba, w: number, h: number, quantity: number, cfg: Partial<StickerConfig> = {}): PlanDesign {
  const o = buildStickerOutlines(art, w, h, { ...DEFAULT_STICKER_CONFIG, ...cfg }, { keepoutMm: KEEPOUT });
  return { id, label: id, quantity, cutline: o.cutlineFlat, keepout: o.keepout };
}

let circle: PlanDesign;
let star: PlanDesign;
let character: PlanDesign;
let bar: PlanDesign;

beforeAll(() => {
  circle = design("circle", circleArt(700), 50, 50, 1);
  star = design("star", starArt(700), 60, 60, 1);
  character = design("character", characterArt(800), 70, 70, 1);
  bar = design("bar", barArt(1200), 200, 20, 1);
});

const withQty = (d: PlanDesign, quantity: number): PlanDesign => ({ ...d, quantity });
const total = (plan: ReturnType<typeof planSheets>) => plan.sheets.reduce((s, x) => s + x.placements.length, 0);

describe("nesting", () => {
  it("packs identical stickers on A4 with no overlaps, the margin kept and the spacing respected", () => {
    const designs = [withQty(circle, 12)];
    const plan = planSheets(designs, "A4", OPTS);
    expect(plan.unplaced).toEqual([]);
    expect(plan.sheets).toHaveLength(1);
    expect(total(plan)).toBe(12);
    const report = verifyPlan(plan, designs, OPTS);
    expect(report.issues).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.minSpacingMm).toBeGreaterThanOrEqual(OPTS.minSpacingMm - 0.15);
    expect(report.minEdgeMm).toBeGreaterThanOrEqual(OPTS.marginMm - 0.15);
    // and tighter than a naive grid on bounding boxes (3 across × 5 down = 15 max at 48 mm pitch)
    expect(plan.sheets[0].fill).toBeGreaterThan(0.3);
  });

  it("packs irregular shapes tighter than a bounding-box grid would", () => {
    // stars are 60 × 60 mm: a grid with 3 mm gaps fits 3 × 4 = 12 on A4's 190 × 277 mm; shape-aware nesting must beat that
    const designs = [withQty(star, 14)];
    const plan = planSheets(designs, "A4", OPTS);
    expect(plan.unplaced).toEqual([]);
    expect(plan.sheets).toHaveLength(1);
    expect(verifyPlan(plan, designs, OPTS).ok).toBe(true);
  });

  it("mixes designs and sizes on the same sheets without collisions", () => {
    const designs = [withQty(circle, 4), withQty(star, 3), withQty(character, 5), withQty(bar, 2)];
    const plan = planSheets(designs, "A4", OPTS);
    expect(plan.unplaced).toEqual([]);
    expect(total(plan)).toBe(14);
    const report = verifyPlan(plan, designs, OPTS);
    expect(report.issues).toEqual([]);
    // every copy is present exactly once
    const seen = new Set(plan.sheets.flatMap((s) => s.placements.map((p) => `${p.designId}#${p.instance}`)));
    expect(seen.size).toBe(14);
  });

  it("rotates a long sticker when that is the only way it fits", () => {
    const tall: PlanDesign = withQty({ ...bar }, 1);
    // 200 mm long does not fit across A4's 190 mm usable width, but does fit along 277 mm
    const rotated = planSheets([tall], "A4", OPTS);
    expect(rotated.unplaced).toEqual([]);
    expect(rotated.sheets[0].placements[0].rotationDeg % 180).toBe(90);
    const fixed = planSheets([tall], "A4", { ...OPTS, rotations: [0] });
    expect(fixed.unplaced).toHaveLength(1);
    expect(fixed.unplaced[0].copies).toBe(1);
  });

  it("opens extra sheets when one is not enough and keeps every sheet valid", () => {
    const designs = [withQty(circle, 40)];
    const plan = planSheets(designs, "A4", OPTS);
    expect(plan.unplaced).toEqual([]);
    expect(plan.sheets.length).toBeGreaterThanOrEqual(3);
    expect(total(plan)).toBe(40);
    expect(verifyPlan(plan, designs, OPTS).ok).toBe(true);
  });

  it("reports stickers that cannot fit instead of dropping them silently", () => {
    const huge: PlanDesign = design("huge", squareFill(), 250, 250, 2);
    const plan = planSheets([huge], "A4", OPTS);
    expect(plan.sheets).toHaveLength(0);
    expect(plan.unplaced).toEqual([{ designId: "huge", copies: 2, reason: expect.stringContaining("Larger") }]);
    const a3 = planSheets([huge], "A3", OPTS);
    expect(a3.unplaced).toEqual([]);
    expect(total(a3)).toBe(2);
  });

  describe("choosing A4 or A3", () => {
    it("uses one A4 for a small order", () => {
      const plan = planSheets([withQty(circle, 4)], "auto", OPTS);
      expect(plan.sheets.map((s) => s.format.id)).toEqual(["A4"]);
    });

    it("moves a medium order to A3 when that is fewer sheets for the same paper", () => {
      const designs = [withQty(circle, 24)];
      const plan = planSheets(designs, "auto", OPTS);
      expect(plan.unplaced).toEqual([]);
      expect(plan.paperUnits).toBeLessThanOrEqual(2);
      expect(plan.sheets.map((s) => s.format.id)).toEqual(["A3"]);
      expect(verifyPlan(plan, designs, OPTS).ok).toBe(true);
    });

    it("mixes A3 sheets with an A4 tail to waste less paper", () => {
      const designs = [withQty(circle, 46)];
      const plan = planSheets(designs, "auto", OPTS);
      expect(plan.unplaced).toEqual([]);
      const all4 = planSheets(designs, "A4", OPTS);
      const all3 = planSheets(designs, "A3", OPTS);
      expect(plan.paperUnits).toBeLessThanOrEqual(Math.min(all4.paperUnits, all3.paperUnits));
      expect(verifyPlan(plan, designs, OPTS).ok).toBe(true);
    });

    it("picks A3 when something is too big for A4", () => {
      const huge: PlanDesign = design("huge", squareFill(), 250, 250, 1);
      const plan = planSheets([huge, withQty(circle, 2)], "auto", OPTS);
      expect(plan.unplaced).toEqual([]);
      expect(plan.sheets.every((s) => s.format.id === "A3")).toBe(true);
    });
  });

  it("is deterministic", () => {
    const designs = [withQty(circle, 6), withQty(star, 4), withQty(character, 3)];
    const a = JSON.stringify(planSheets(designs, "auto", OPTS));
    const b = JSON.stringify(planSheets(designs, "auto", OPTS));
    expect(a).toBe(b);
  });
});

function squareFill(): Rgba {
  const w = 400;
  const data = new Uint8ClampedArray(w * w * 4);
  for (let i = 0; i < w * w; i++) {
    data[i * 4] = 40;
    data[i * 4 + 1] = 110;
    data[i * 4 + 2] = 220;
    data[i * 4 + 3] = 255;
  }
  return { width: w, height: w, data };
}

describe("organised layouts", () => {
  const angles = (plan: ReturnType<typeof planSheets>) => new Set(plan.sheets.flatMap((sh) => sh.placements.map((p) => p.rotationDeg)));

  it("keeps every copy of a sticker in one orientation when that costs no extra paper", () => {
    const designs = [withQty(character, 12)];
    const plan = planSheets(designs, "auto", OPTS);
    expect(plan.unplaced).toEqual([]);
    expect(angles(plan).size).toBe(1);
    expect(verifyPlan(plan, designs, OPTS).ok).toBe(true);
  });

  it("rotates stickers only when that saves a sheet", () => {
    // 11 of them fit on one A4 only when tucked into each other; upright they need two
    const designs = [withQty(character, 11)];
    const plan = planSheets(designs, "A4", OPTS);
    expect(plan.unplaced).toEqual([]);
    expect(plan.sheets).toHaveLength(1);
    expect(angles(plan).size).toBeGreaterThan(1);
    expect(verifyPlan(plan, designs, OPTS).ok).toBe(true);
  });

  it("is the same every time", () => {
    const designs = [withQty(character, 7), withQty(circle, 5)];
    const a = planSheets(designs, "auto", OPTS);
    const b = planSheets(designs, "auto", OPTS);
    expect(JSON.stringify(a.sheets.map((s) => s.placements.map((p) => [p.designId, p.instance, p.rotationDeg, p.matrix])))).toBe(JSON.stringify(b.sheets.map((s) => s.placements.map((p) => [p.designId, p.instance, p.rotationDeg, p.matrix]))));
  });
});
