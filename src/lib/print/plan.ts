/**
 * Turns an order's stickers into printable sheets: which sheets (A4 / A3 / both), which sticker on
 * which sheet and where, with exact verification of the result.
 */
import { placeOnSheet, prepareDesign, placedPolys, SheetGrid, type NestArea, type PreparedDesign, type Placement } from "./nest";
import { boxesNear, polyBounds, polygonDistance, polygonsOverlap, polysBounds, type Box, type Poly } from "./polygon";
import { SHEET_FORMATS, type SheetChoice, type SheetFormat, type SheetFormatId } from "./types";

export interface PlanDesign {
  id: string;
  /** Free text for summaries. */
  label: string;
  quantity: number;
  /** Cut path(s), flattened, design coordinates (mm). */
  cutline: Poly[];
  /** Zone to keep clear of other stickers, design coordinates (mm). */
  keepout: Poly[];
}

export interface PlanOptions {
  marginMm: number;
  /** Smallest distance allowed between two cut paths. */
  minSpacingMm: number;
  /** How far keep-out zones reach beyond the cut path (the nesting uses half the spacing, or the bleed). */
  keepoutMm: number;
  rotations: number[];
  cellMm?: number;
}

export interface PlannedSheet {
  format: SheetFormat;
  /** 1-based number among the sheets of the same format. */
  number: number;
  /** 1-based number among all sheets of the order. */
  overall: number;
  placements: Placement[];
  /** Share of the usable area covered by cut shapes, 0–1. */
  fill: number;
}

export interface UnplacedDesign {
  designId: string;
  copies: number;
  reason: string;
}

export interface SheetPlan {
  strategy: "A4" | "A3" | "mixed";
  sheets: PlannedSheet[];
  unplaced: UnplacedDesign[];
  /** Paper used, in A4 units (an A3 sheet counts 2). */
  paperUnits: number;
}

export function usableArea(fmt: SheetFormat, marginMm: number, keepoutMm: number): NestArea {
  return { x: marginMm - keepoutMm, y: marginMm - keepoutMm, w: fmt.widthMm - 2 * marginMm + 2 * keepoutMm, h: fmt.heightMm - 2 * marginMm + 2 * keepoutMm };
}

interface Copy {
  design: PreparedDesign;
  instance: number;
}

function expand(designs: PreparedDesign[], quantities: Map<string, number>): Copy[] {
  const copies: Copy[] = [];
  const order = designs.slice().sort((a, b) => b.areaMm2 - a.areaMm2 || a.id.localeCompare(b.id));
  for (const d of order) for (let i = 0; i < (quantities.get(d.id) ?? 0); i++) copies.push({ design: d, instance: i });
  return copies;
}

/** Packs copies onto as many sheets of one format as needed. */
function packFormat(fmt: SheetFormat, copies: Copy[], opts: PlanOptions): { sheets: Placement[][]; unplaced: Copy[] } {
  const area = usableArea(fmt, opts.marginMm, opts.keepoutMm);
  const cell = opts.cellMm ?? 0.5;
  const sheets: Array<{ grid: SheetGrid; placements: Placement[] }> = [];
  const unplaced: Copy[] = [];
  for (const c of copies) {
    let placed: Placement | null = null;
    for (const s of sheets) {
      placed = placeOnSheet(s.grid, c.design, c.instance);
      if (placed) {
        s.placements.push(placed);
        break;
      }
    }
    if (!placed) {
      const grid = new SheetGrid(area, cell);
      const p = placeOnSheet(grid, c.design, c.instance);
      if (!p) {
        unplaced.push(c);
        continue;
      }
      sheets.push({ grid, placements: [p] });
    }
  }
  return { sheets: sheets.map((s) => s.placements), unplaced };
}

const sheetFill = (fmt: SheetFormat, placements: Placement[], byId: Map<string, PlanDesign>, opts: PlanOptions) => {
  let used = 0;
  for (const p of placements) {
    const d = byId.get(p.designId)!;
    for (const poly of d.cutline) {
      let s = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        s += a.x * b.y - b.x * a.y;
      }
      used += Math.abs(s / 2);
    }
  }
  return used / ((fmt.widthMm - 2 * opts.marginMm) * (fmt.heightMm - 2 * opts.marginMm));
};

const unplacedCopies = (p: SheetPlan) => p.unplaced.reduce((s, u) => s + u.copies, 0);

/**
 * Plans the sheets for an order and returns the most ORGANISED layout that does not cost more paper.
 *
 * Two candidates are compared: a tidy one where every sticker keeps a single orientation (rows that read
 * left to right), and a dense one that may rotate each sticker to tuck it into gaps. The tidy layout is
 * used unless the dense one places more stickers or needs less paper or fewer sheets: rotation is there to
 * save sheets, not to scatter the same sticker in every direction.
 */
export function planSheets(designs: PlanDesign[], choice: SheetChoice, opts: PlanOptions): SheetPlan {
  const dense = planWith(designs, choice, opts);
  const first = opts.rotations[0] ?? 0;
  // one orientation as given, and the same turned a quarter (when that is allowed): whichever packs better
  const tidyAngles = [first, ...opts.rotations.filter((a) => ((a - first) % 360 + 360) % 360 === 90)].slice(0, 2);
  if (opts.rotations.length <= 1) return dense;
  let tidy: SheetPlan | null = null;
  for (const angle of tidyAngles) {
    const candidate = planWith(designs, choice, { ...opts, rotations: [angle] });
    const better = !tidy || unplacedCopies(candidate) < unplacedCopies(tidy) || (unplacedCopies(candidate) === unplacedCopies(tidy) && (candidate.paperUnits < tidy.paperUnits || (candidate.paperUnits === tidy.paperUnits && candidate.sheets.length < tidy.sheets.length)));
    if (better) tidy = candidate;
  }
  if (!tidy) return dense;
  const noWorse = unplacedCopies(tidy) <= unplacedCopies(dense) && tidy.paperUnits <= dense.paperUnits && tidy.sheets.length <= dense.sheets.length;
  return noWorse ? tidy : dense;
}

/** One planning pass with exactly the rotations in `opts`. `choice` "auto" tries all-A4, all-A3 and A3-plus-an-A4-tail and keeps the one that uses the least paper (then the fewest sheets). */
function planWith(designs: PlanDesign[], choice: SheetChoice, opts: PlanOptions): SheetPlan {
  const byId = new Map(designs.map((d) => [d.id, d]));
  const prepared = designs.filter((d) => d.quantity > 0).map((d) => prepareDesign({ id: d.id, keepout: d.keepout }, { cellMm: opts.cellMm, rotations: opts.rotations }));
  const quantities = new Map(designs.map((d) => [d.id, d.quantity]));
  const copies = expand(prepared, quantities);

  const build = (strategy: SheetPlan["strategy"], parts: Array<{ fmt: SheetFormat; sheets: Placement[][] }>, unplaced: Copy[]): SheetPlan => {
    const sheets: PlannedSheet[] = [];
    let overall = 0;
    for (const part of parts) {
      part.sheets.forEach((placements, i) => {
        sheets.push({ format: part.fmt, number: i + 1, overall: ++overall, placements, fill: sheetFill(part.fmt, placements, byId, opts) });
      });
    }
    const grouped = new Map<string, UnplacedDesign>();
    for (const c of unplaced) {
      const g = grouped.get(c.design.id) ?? { designId: c.design.id, copies: 0, reason: "Larger than the printable area of the sheet" };
      g.copies++;
      grouped.set(c.design.id, g);
    }
    // the label says what was actually used: a "mixed" plan whose A3 part came out empty is just an A4 plan
    const used = new Set(sheets.map((x) => x.format.id));
    const label: SheetPlan["strategy"] = used.size > 1 ? "mixed" : used.has("A3") ? "A3" : used.has("A4") ? "A4" : strategy;
    return { strategy: label, sheets, unplaced: [...grouped.values()], paperUnits: sheets.reduce((s, x) => s + x.format.areaUnits, 0) };
  };

  const single = (id: SheetFormatId): SheetPlan => {
    const fmt = SHEET_FORMATS[id];
    const r = packFormat(fmt, copies, opts);
    return build(id, [{ fmt, sheets: r.sheets }], r.unplaced);
  };

  if (choice === "A4" || choice === "A3") return single(choice);

  const plans: SheetPlan[] = [single("A4"), single("A3")];

  // A3 sheets, then the last one moved to an A4 when everything on it fits there.
  const a3 = packFormat(SHEET_FORMATS.A3, copies, opts);
  if (a3.sheets.length >= 1 && a3.unplaced.length === 0) {
    const last = a3.sheets[a3.sheets.length - 1];
    const lastCopies: Copy[] = last.map((p) => ({ design: prepared.find((d) => d.id === p.designId)!, instance: p.instance }));
    const tail = packFormat(SHEET_FORMATS.A4, lastCopies, opts);
    if (tail.unplaced.length === 0 && tail.sheets.length === 1) {
      plans.push(build("mixed", [{ fmt: SHEET_FORMATS.A3, sheets: a3.sheets.slice(0, -1) }, { fmt: SHEET_FORMATS.A4, sheets: tail.sheets }], []));
    }
  }

  // fewest unplaced copies first, then least paper, then fewest sheets, then the more convenient strategy
  const rank = { A3: 0, mixed: 1, A4: 2 } as const;
  plans.sort((x, y) => {
    const ux = x.unplaced.reduce((s, u) => s + u.copies, 0);
    const uy = y.unplaced.reduce((s, u) => s + u.copies, 0);
    return ux - uy || x.paperUnits - y.paperUnits || x.sheets.length - y.sheets.length || rank[x.strategy] - rank[y.strategy];
  });
  return plans[0];
}

// ---------------------------------------------------------------------------
// Verification with exact geometry
// ---------------------------------------------------------------------------

export interface LayoutIssue {
  sheet: number;
  message: string;
}

export interface LayoutReport {
  ok: boolean;
  /** Smallest gap between any two cut paths on the same sheet, mm (Infinity with a single sticker). */
  minSpacingMm: number;
  /** Smallest distance from a cut path to the sheet edge, mm. */
  minEdgeMm: number;
  copies: number;
  issues: LayoutIssue[];
}

/** Checks the plan against the designs' real cut paths. Does not trust the nesting grid. */
export function verifyPlan(plan: SheetPlan, designs: PlanDesign[], opts: Pick<PlanOptions, "marginMm" | "minSpacingMm">, tolMm = 0.15): LayoutReport {
  const byId = new Map(designs.map((d) => [d.id, d]));
  const issues: LayoutIssue[] = [];
  let minSpacing = Infinity;
  let minEdge = Infinity;
  let copies = 0;
  for (const sheet of plan.sheets) {
    const items = sheet.placements.map((p) => {
      const d = byId.get(p.designId)!;
      const polys = placedPolys(d.cutline, p);
      return { polys, box: polysBounds(polys), p };
    });
    copies += items.length;
    for (const it of items) {
      const b = it.box;
      const edge = Math.min(b.minX, b.minY, sheet.format.widthMm - b.maxX, sheet.format.heightMm - b.maxY);
      minEdge = Math.min(minEdge, edge);
      if (edge < opts.marginMm - tolMm) issues.push({ sheet: sheet.overall, message: `A cut path is ${edge.toFixed(2)} mm from the sheet edge (margin ${opts.marginMm} mm).` });
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (!boxesNear(items[i].box, items[j].box, opts.minSpacingMm + 1)) continue;
        let d = Infinity;
        for (const a of items[i].polys) {
          for (const b of items[j].polys) {
            if (polygonsOverlap(a, b)) d = 0;
            else d = Math.min(d, polygonDistance(a, b, 0));
          }
        }
        minSpacing = Math.min(minSpacing, d);
        if (d <= 0) issues.push({ sheet: sheet.overall, message: `Two cut paths overlap (${items[i].p.designId} #${items[i].p.instance + 1} and ${items[j].p.designId} #${items[j].p.instance + 1}).` });
        else if (d < opts.minSpacingMm - tolMm) issues.push({ sheet: sheet.overall, message: `Two cut paths are only ${d.toFixed(2)} mm apart (minimum ${opts.minSpacingMm} mm).` });
      }
    }
  }
  return { ok: issues.length === 0 && plan.unplaced.length === 0, minSpacingMm: minSpacing, minEdgeMm: minEdge, copies, issues };
}

export type { Box };
export { polyBounds };
