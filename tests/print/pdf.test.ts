import { beforeAll, describe, expect, it } from "vitest";
import { planSheets, verifyPlan, type PlanDesign, type PlanOptions, type SheetPlan } from "@/lib/print/plan";
import { buildStickerOutlines, type StickerOutlines } from "@/lib/print/sticker";
import { DEFAULT_CUTLINE, DEFAULT_POSTER_CONFIG, DEFAULT_PRINT_SETTINGS, DEFAULT_STICKER_CONFIG, SHEET_FORMATS, type PrintSettings, type SheetChoice, type SheetFormatId, type StickerConfig } from "@/lib/print/types";
import { buildSheetPdf, type StickerPrintDesign } from "@/lib/print/pdf/sheet";
import { buildPosterPdf } from "@/lib/print/pdf/poster";
import { inspectPdf, type PdfReport } from "@/lib/print/pdf/inspect";
import { validatePosterReport, validateSheetReport, type SheetExpectation, type Validation } from "@/lib/print/pdf/validate";
import { computePosterLayout } from "@/lib/print/poster";
import { sha256Hex } from "@/lib/print/deflate";
import { placedArtworkBox } from "@/lib/print/job";
import { barArt, characterArt, circleArt, opaquePhoto, starArt, starVectorInner } from "./fixtures";
import type { Rgba } from "../vector/harness";

const KEEPOUT = 1.5;
const SETTINGS: PrintSettings = DEFAULT_PRINT_SETTINGS;
const OPTS: PlanOptions = { marginMm: SETTINGS.marginMm, minSpacingMm: SETTINGS.minSpacingMm, keepoutMm: KEEPOUT, rotations: [0, 90, 180, 270] };
const WHEN = "2026-12-20T10:00:00Z";

interface Built {
  plan: PlanDesign;
  print: StickerPrintDesign;
  outlines: StickerOutlines;
  w: number;
  h: number;
}

function build(id: string, art: Rgba, w: number, h: number, quantity: number, cfg: Partial<StickerConfig> = {}, vector?: { inner: string; width: number; height: number }): Built {
  const outlines = buildStickerOutlines(art, w, h, { ...DEFAULT_STICKER_CONFIG, ...cfg }, { keepoutMm: KEEPOUT });
  return {
    plan: { id, label: id, quantity, cutline: outlines.cutlineFlat, keepout: outlines.keepout },
    print: { id, label: id, widthMm: w, heightMm: h, outlines, borderColor: cfg.borderColor ?? "#ffffff", art: vector ? { mode: "vector", ...vector } : { mode: "raster", raster: art } },
    outlines,
    w,
    h,
  };
}

interface Produced {
  plan: SheetPlan;
  files: Array<{ format: SheetFormatId; bytes: Uint8Array; report: PdfReport; validation: Validation; warnings: string[] }>;
}

async function produce(list: Built[], choice: SheetChoice, settings: PrintSettings = SETTINGS, kind: "production" | "cutlines" = "production", tamper?: (exp: SheetExpectation) => void): Promise<Produced> {
  const plan = planSheets(list.map((b) => b.plan), choice, { ...OPTS, marginMm: settings.marginMm, minSpacingMm: settings.minSpacingMm });
  expect(plan.unplaced).toEqual([]);
  const designs = new Map(list.map((b) => [b.plan.id, b.print]));
  const files: Produced["files"] = [];
  for (const id of ["A4", "A3"] as const) {
    const sheets = plan.sheets.filter((s) => s.format.id === id);
    if (!sheets.length) continue;
    const format = SHEET_FORMATS[id];
    const res = await buildSheetPdf({ reference: "Order-1234", format, sheets, designs, settings, createdAt: WHEN, kind });
    const report = await inspectPdf(res.bytes);
    const exp: SheetExpectation = {
      kind,
      format,
      marginMm: settings.marginMm,
      minSpacingMm: settings.minSpacingMm,
      cutline: settings.cutline,
      slug: settings.slug,
      pages: sheets.map((s) => s.placements.map((p) => ({ designId: p.designId, artBox: placedArtworkBox(list.find((b) => b.plan.id === p.designId)!.outlines.artwork, p.matrix) }))),
      designs: new Map(list.map((b) => [b.plan.id, { label: b.plan.id, widthMm: b.w, heightMm: b.h, cutlineFlat: b.outlines.cutlineFlat, borderColor: b.print.borderColor, art: b.print.art.mode }])),
    };
    tamper?.(exp);
    files.push({ format: id, bytes: res.bytes, report, validation: validateSheetReport(report, exp), warnings: res.warnings });
  }
  return { plan, files };
}

const failed = (v: Validation) => v.checks.filter((c) => !c.ok && c.severity === "error").map((c) => `${c.label}${c.detail ? ` (${c.detail})` : ""}`);

let circle: Built;
let star: Built;
let character: Built;
let bar: Built;

beforeAll(() => {
  circle = build("circle", circleArt(600), 50, 50, 1);
  star = build("star", starArt(700), 60, 60, 1);
  character = build("character", characterArt(800), 70, 70, 1);
  bar = build("bar", barArt(1200), 120, 12, 1);
});

const qty = (b: Built, n: number): Built => ({ ...b, plan: { ...b.plan, quantity: n } });

describe("sticker sheet PDFs", () => {
  it("writes one design, several copies, on an A4 page that validates from its bytes", async () => {
    const { files, plan } = await produce([qty(star, 6)], "A4");
    expect(plan.sheets).toHaveLength(1);
    const f = files[0];
    expect(failed(f.validation)).toEqual([]);
    expect(f.validation.ok).toBe(true);
    const page = f.report.pages[0];
    expect(page.widthMm).toBeCloseTo(210, 2);
    expect(page.heightMm).toBeCloseTo(297, 2);
    expect(page.images).toHaveLength(6);
    expect(page.strokes).toHaveLength(6);
    for (const im of page.images) {
      expect(im.widthMm).toBeCloseTo(60, 2);
      expect(im.heightMm).toBeCloseTo(60, 2);
      expect(im.layer).toBe("Artwork");
    }
    for (const s of page.strokes) {
      expect(s.layer).toBe("CutContour");
      expect(s.spot).toBe("CutContour");
      expect(s.lineWidthPt).toBeCloseTo(0.25, 3);
    }
    expect(f.report.spotColors).toEqual(["CutContour"]);
    expect(f.report.printScaling).toBe("None");
    expect(f.report.version).toBe("1.7");
  });

  it("keeps the picture proportions of rotated copies (quarter turns, never stretched)", async () => {
    const { files } = await produce([qty(star, 9)], "A4");
    const page = files[0].report.pages[0];
    for (const im of page.images) {
      expect(im.widthMm / im.heightMm).toBeCloseTo(1, 3);
      const turns = ((im.rotationDeg % 90) + 90) % 90;
      expect(Math.min(turns, 90 - turns)).toBeLessThan(0.01);
    }
  });

  it("lays out different designs and sizes on one sheet and matches every cut path to its own sticker", async () => {
    const list = [qty(circle, 4), qty(star, 3), qty(character, 4), qty(bar, 2)];
    const { files } = await produce(list, "A4");
    expect(files).toHaveLength(1);
    expect(failed(files[0].validation)).toEqual([]);
    expect(files[0].validation.measured.stickers).toBe(13);
    // physical sizes found in the file: 4 × 50, 3 × 60, 4 × 70, 2 × 120×12 (in either orientation)
    const sizes = files[0].report.pages.flatMap((p) => p.images.map((i) => [Math.max(i.widthMm, i.heightMm), Math.min(i.widthMm, i.heightMm)].map((v) => Math.round(v))));
    const count = (w: number, h: number) => sizes.filter(([a, b]) => a === w && b === h).length;
    expect(count(50, 50)).toBe(4);
    expect(count(60, 60)).toBe(3);
    expect(count(70, 70)).toBe(4);
    expect(count(120, 12)).toBe(2);
  });

  it("spreads a big order over several pages, every sticker once, each page valid", async () => {
    const { files, plan } = await produce([qty(circle, 40)], "A4");
    expect(plan.sheets.length).toBeGreaterThan(1);
    const f = files[0];
    expect(f.report.pages).toHaveLength(plan.sheets.length);
    expect(f.validation.measured.stickers).toBe(40);
    expect(failed(f.validation)).toEqual([]);
    expect(f.report.pages.reduce((s, p) => s + p.strokes.length, 0)).toBe(40);
  });

  it("uses A3 pages with the right paper size when the order needs them", async () => {
    // 36 × 50 mm circles do not fit one A4 but do fit one A3
    const { files, plan } = await produce([qty(circle, 26)], "A3");
    expect(plan.sheets.every((s) => s.format.id === "A3")).toBe(true);
    const f = files[0];
    expect(f.format).toBe("A3");
    expect(f.report.pages[0].widthMm).toBeCloseTo(297, 2);
    expect(f.report.pages[0].heightMm).toBeCloseTo(420, 2);
    expect(failed(f.validation)).toEqual([]);
  });

  it("produces one file per paper size when the plan mixes A3 and A4", async () => {
    const big = build("poster-sticker", circleArt(600), 190, 190, 3);
    const { files, plan } = await produce([big, qty(circle, 9)], "auto");
    const formats = new Set(plan.sheets.map((s) => s.format.id));
    for (const f of files) expect(failed(f.validation)).toEqual([]);
    expect(files.map((f) => f.format).sort()).toEqual([...formats].sort());
    expect(files.reduce((s, f) => s + f.validation.measured.stickers, 0)).toBe(12);
  });

  it("draws vector artwork as paths instead of a picture, at the sticker's physical size", async () => {
    const vec = build("star-vector", starArt(700), 60, 60, 5, {}, starVectorInner());
    const { files } = await produce([vec], "A4");
    const f = files[0];
    expect(failed(f.validation)).toEqual([]);
    const page = f.report.pages[0];
    expect(page.images).toHaveLength(0);
    expect(page.strokes).toHaveLength(5);
    // each sticker: one border-colour underprint plus the star's own fill
    expect(page.fills.length).toBe(10);
    const starFills = page.fills.filter((p) => p.rgb && Math.abs(p.rgb[0] - 0xe8 / 255) < 0.01 && Math.abs(p.rgb[1] - 0xb9 / 255) < 0.01);
    expect(starFills).toHaveLength(5);
    for (const fl of starFills) {
      const xs = fl.polys[0].map((p) => p.x);
      const ys = fl.polys[0].map((p) => p.y);
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      // the star is 894 units wide and 850 tall in its 1000-unit box; after a quarter turn either axis may carry the width
      expect(Math.max(w, h)).toBeCloseTo(0.894 * 60, 0);
      expect(Math.min(w, h)).toBeCloseTo(0.8507 * 60, 0);
    }
  });

  it("lets traced artwork keep its own seam strokes, apart from the cut paths", async () => {
    // the vector engine puts a stroke-only "seams" group under its fills to hide hairline gaps between shapes
    const base = starVectorInner();
    const seams = `<g id="seams" fill="none" stroke-width="1.6" stroke-linejoin="round"><path stroke="#b59fcf" d="M100 100L900 100L900 900Z"/><path stroke="#909090" d="M200 300L700 300L700 800Z"/></g>`;
    const vec = build("star-seams", starArt(700), 60, 60, 4, {}, { ...base, inner: seams + base.inner });
    const { files } = await produce([vec], "A4");
    const f = files[0];
    expect(failed(f.validation)).toEqual([]);
    const page = f.report.pages[0];
    const cut = page.strokes.filter((p) => p.layer === SETTINGS.cutline.layerName);
    const art = page.strokes.filter((p) => p.layer !== SETTINGS.cutline.layerName);
    expect(cut).toHaveLength(4);
    expect(art.length).toBeGreaterThanOrEqual(8); // two seam paths per sticker
    expect(art.every((p) => p.layer === "Artwork" && p.spot === null)).toBe(true);
    expect(f.validation.measured.stickers).toBe(4);
  });

  it("validates one sheet that mixes raster and vector designs", async () => {
    const vec = build("star-vector", starArt(700), 60, 60, 3, {}, starVectorInner());
    const { files } = await produce([qty(circle, 4), vec, qty(character, 2)], "A4");
    const f = files[0];
    expect(failed(f.validation)).toEqual([]);
    const page = f.report.pages[0];
    expect(page.images).toHaveLength(6); // the raster designs only
    expect(f.validation.measured.stickers).toBe(9);
    expect(f.validation.checks.some((c) => c.id === "vector-0" && c.ok)).toBe(true);
  });

  it("measures vector artwork as paths: inside its cut path, at its exact physical size", async () => {
    const vec = build("star-vector", starArt(700), 60, 60, 4, {}, starVectorInner());
    const { files } = await produce([vec], "A4");
    const page = files[0].report.pages[0];
    const cuts = page.strokes.filter((p) => p.layer === SETTINGS.cutline.layerName);
    expect(cuts).toHaveLength(4);
    const box = (polys: Array<Array<{ x: number; y: number }>>) => {
      const xs = polys.flat().map((p) => p.x);
      const ys = polys.flat().map((p) => p.y);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    for (const cut of cuts) {
      const c = box(cut.polys);
      const inside = page.fills.filter((f) => f.layer === "Artwork" && box(f.polys).x0 >= c.x0 - 0.3 && box(f.polys).x1 <= c.x1 + 0.3 && box(f.polys).y0 >= c.y0 - 0.3 && box(f.polys).y1 <= c.y1 + 0.3);
      expect(inside.length).toBeGreaterThanOrEqual(1); // the traced shapes (the border colour extends past the cut path by the bleed)
      // the traced star spans its viewBox share of the 60 mm design box: 89.4% × 85% (the shape's own proportions)
      const u = box(inside.flatMap((f) => f.polys));
      const w = u.x1 - u.x0;
      const h = u.y1 - u.y0;
      const quarterTurn = Math.abs(w - 53.64) < 0.3 && Math.abs(h - 51.0) < 0.3;
      const turned = Math.abs(w - 51.0) < 0.3 && Math.abs(h - 53.64) < 0.3;
      expect(quarterTurn || turned, `artwork box ${w.toFixed(2)} × ${h.toFixed(2)} mm`).toBe(true);
    }
    expect(failed(files[0].validation)).toEqual([]);
  });

  it("flags vector artwork whose printed size is not the one that was approved", async () => {
    const vec = build("star-vector", starArt(700), 60, 60, 3, {}, starVectorInner());
    // the sheet is built at 60 mm; claim the approved size was 45 mm
    const { files } = await produce([vec], "A4", SETTINGS, "production", (exp) => {
      // what the approved artwork would measure at 45 mm: every placed silhouette shrunk about its centre to 75%
      exp.pages = exp.pages.map((page) =>
        page.map((e) => {
          const b = e.artBox!;
          const cx = (b.minX + b.maxX) / 2;
          const cy = (b.minY + b.maxY) / 2;
          return { ...e, artBox: { minX: cx - ((cx - b.minX) * 3) / 4, maxX: cx + ((b.maxX - cx) * 3) / 4, minY: cy - ((cy - b.minY) * 3) / 4, maxY: cy + ((b.maxY - cy) * 3) / 4 } };
        }),
      );
    });
    expect(failed(files[0].validation).join(" | ")).toMatch(/vector artwork is inside every cut path at its exact physical size/);
  });

  it("flags a vector sticker that has no artwork of its own, only the border colour", async () => {
    const empty = build("star-empty", starArt(700), 60, 60, 3, {}, { inner: "", width: 1000, height: 1000 });
    const { files } = await produce([empty], "A4");
    expect(failed(files[0].validation).join(" | ")).toMatch(/vector artwork is inside every cut path/);
  });

  it("flags artwork whose stroke is drawn in the cut colour", async () => {
    const rgbCut = { ...SETTINGS, cutline: { ...DEFAULT_CUTLINE, mode: "rgb" as const, rgb: "#ff00ff" } };
    const base = starVectorInner();
    const rogue = `<g fill="none" stroke="#ff00ff" stroke-width="2"><path d="M100 100L900 100L900 900Z"/></g>`;
    const vec = build("star-rogue", starArt(700), 60, 60, 3, {}, { ...base, inner: rogue + base.inner });
    const { files } = await produce([vec], "A4", rgbCut);
    expect(failed(files[0].validation).join(" | ")).toMatch(/nothing but the cut paths/);
  });

  it("writes a cut-paths-only file with no artwork at all", async () => {
    const { files } = await produce([qty(star, 5), qty(circle, 3)], "A4", SETTINGS, "cutlines");
    const f = files[0];
    expect(failed(f.validation)).toEqual([]);
    const page = f.report.pages[0];
    expect(page.images).toHaveLength(0);
    expect(page.fills).toHaveLength(0);
    expect(page.strokes).toHaveLength(8);
  });

  it("follows the supplier's cut-line convention (spot name, layer name, stroke width, RGB mode)", async () => {
    const custom: PrintSettings = { ...SETTINGS, cutline: { ...DEFAULT_CUTLINE, spotName: "Thru-cut", layerName: "Kiss Cut", strokePt: 0.5, overprint: false, alt: [1, 0, 1, 0] } };
    const spot = await produce([qty(star, 4)], "A4", custom);
    expect(failed(spot.files[0].validation)).toEqual([]);
    expect(spot.files[0].report.spotColors).toEqual(["Thru-cut"]);
    expect(spot.files[0].report.layers).toContain("Kiss Cut");
    expect(spot.files[0].report.pages[0].strokes.every((s) => s.layer === "Kiss Cut" && !s.overprint)).toBe(true);

    const rgb: PrintSettings = { ...SETTINGS, cutline: { ...DEFAULT_CUTLINE, mode: "rgb", rgb: "#ff0000", layerName: "CUT" } };
    const r = await produce([qty(star, 4)], "A4", rgb);
    expect(failed(r.files[0].validation)).toEqual([]);
    expect(r.files[0].report.spotColors).toEqual([]);
    expect(r.files[0].report.pages[0].strokes.every((s) => s.rgb && s.rgb[0] > 0.99 && s.rgb[1] < 0.01)).toBe(true);
  });

  it("writes byte-identical files for the same order", async () => {
    const a = await produce([qty(star, 5), qty(circle, 4)], "A4");
    const b = await produce([qty(star, 5), qty(circle, 4)], "A4");
    expect(await sha256Hex(a.files[0].bytes)).toBe(await sha256Hex(b.files[0].bytes));
  });

  it("keeps the job slug on a layer that does not print", async () => {
    const { files } = await produce([qty(circle, 2)], "A4");
    const r = files[0].report;
    expect(r.nonPrintingLayers).toEqual(["Job info"]);
    const text = r.pages[0].text[0];
    expect(text.layer).toBe("Job info");
    expect(text.text).toContain("Order-1234");
    expect(text.text).toContain("A4 sheet 1 of 1");
    const none = await produce([qty(circle, 2)], "A4", { ...SETTINGS, slug: false });
    expect(none.files[0].report.pages[0].text).toHaveLength(0);
  });

  it("stores no effects: no shadows, transparency groups or soft masks outside the artwork's own alpha", async () => {
    const { files } = await produce([qty(star, 4)], "A4");
    for (const p of files[0].report.pages) {
      expect(p.effects).toEqual([]);
      expect(p.unsupportedOperators).toEqual([]);
    }
    // the only transparency is each picture's own cut-out alpha
    expect(files[0].report.pages[0].images.every((i) => i.hasSoftMask)).toBe(true);
  });

  it("limits the embedded resolution to the configured maximum and warns about soft artwork", async () => {
    const hi = build("hi", circleArt(1800), 30, 30, 1); // 1800 px over 30 mm = 1524 dpi
    const capped = await produce([hi], "A4", { ...SETTINGS, maxDpi: 300 });
    const im = capped.files[0].report.pages[0].images[0];
    expect(im.dpi).toBeLessThanOrEqual(301);
    expect(im.dpi).toBeGreaterThan(290);
    const low = build("low", circleArt(120), 80, 80, 1); // 120 px over 80 mm = 38 dpi
    const soft = await produce([low], "A4");
    expect(soft.files[0].warnings.join(" ")).toMatch(/below 150 dpi/);
    expect(soft.files[0].validation.checks.find((c) => c.id === "dpi-hard")?.ok).toBe(false);
    expect(soft.files[0].validation.ok).toBe(false);
  });

  it("agrees with the planner's own geometric verification", async () => {
    const list = [qty(circle, 5), qty(star, 5), qty(character, 3)];
    const { plan, files } = await produce(list, "A4");
    const planner = verifyPlan(plan, list.map((b) => b.plan), OPTS);
    expect(planner.ok).toBe(true);
    expect(files[0].validation.measured.minSpacingMm).toBeGreaterThanOrEqual(SETTINGS.minSpacingMm - 0.15);
    expect(files[0].validation.measured.minEdgeMm).toBeGreaterThanOrEqual(SETTINGS.marginMm - 0.15);
  });
});

describe("the validators catch faults in the file itself", () => {
  const expFor = (list: Built[], plan: SheetPlan, settings = SETTINGS): SheetExpectation => ({
    kind: "production",
    format: SHEET_FORMATS.A4,
    marginMm: settings.marginMm,
    minSpacingMm: settings.minSpacingMm,
    cutline: settings.cutline,
    slug: settings.slug,
    pages: plan.sheets.map((s) => s.placements.map((p) => ({ designId: p.designId }))),
    designs: new Map(list.map((b) => [b.plan.id, { label: b.plan.id, widthMm: b.w, heightMm: b.h, cutlineFlat: b.outlines.cutlineFlat, borderColor: b.print.borderColor }])),
  });

  async function file(list: Built[], mutate?: (plan: SheetPlan) => void, settings = SETTINGS) {
    const plan = planSheets(list.map((b) => b.plan), "A4", OPTS);
    mutate?.(plan);
    const res = await buildSheetPdf({ reference: "Order-1", format: SHEET_FORMATS.A4, sheets: plan.sheets, designs: new Map(list.map((b) => [b.plan.id, b.print])), settings, createdAt: WHEN, kind: "production" });
    return { plan, report: await inspectPdf(res.bytes), bytes: res.bytes };
  }

  it("flags stickers that were moved onto each other", async () => {
    const list = [qty(circle, 4)];
    const { plan, report } = await file(list, (p) => {
      // drag the second copy onto the first
      const [a, b] = p.sheets[0].placements;
      b.matrix = [...a.matrix] as typeof b.matrix;
    });
    const v = validateSheetReport(report, expFor(list, plan));
    expect(v.ok).toBe(false);
    const msgs = failed(v).join(" | ");
    expect(msgs).toMatch(/overlap/);
    expect(msgs).toMatch(/at least 3 mm apart/);
  });

  it("flags stickers that crowd the sheet edge", async () => {
    const list = [qty(circle, 3)];
    const { plan, report } = await file(list, (p) => {
      const m = p.sheets[0].placements[0].matrix;
      p.sheets[0].placements[0].matrix = [m[0], m[1], m[2], m[3], 2, m[5]];
    });
    const v = validateSheetReport(report, expFor(list, plan));
    expect(failed(v).join(" | ")).toMatch(/from the sheet edge/);
  });

  it("flags artwork that does not have the order's physical size", async () => {
    const list = [qty(circle, 3)];
    const { plan, report } = await file(list);
    const wrong = [{ ...list[0], w: 55, h: 55 }];
    const v = validateSheetReport(report, expFor(wrong, plan));
    expect(v.ok).toBe(false);
    expect(failed(v).join(" | ")).toMatch(/exact physical sizes|real outline/);
  });

  it("flags a missing sticker (quantity short)", async () => {
    const { plan, report } = await file([qty(circle, 4)]);
    const exp = expFor([qty(circle, 5)], plan);
    exp.pages[0].push({ designId: "circle" }); // the order says five; the file holds four
    const v = validateSheetReport(report, exp);
    expect(failed(v).join(" | ")).toMatch(/one cut path per sticker/);
  });

  it("flags a cut path in another colour or on another layer than the supplier asked for", async () => {
    const list = [qty(circle, 3)];
    const { plan, report } = await file(list, undefined, { ...SETTINGS, cutline: { ...DEFAULT_CUTLINE, spotName: "Other", layerName: "Other" } });
    const v = validateSheetReport(report, expFor(list, plan));
    const msgs = failed(v).join(" | ");
    expect(msgs).toMatch(/"CutContour" layer/);
    expect(msgs).toMatch(/defined as a spot colour/);
    expect(msgs).toMatch(/supplier's cut colour|nothing but the cut paths/);
  });

  it("flags a cut path that does not follow the sticker's real outline", async () => {
    const list = [qty(star, 3)];
    const { plan, report } = await file(list);
    // validate against the circle's outline instead of the star's
    const lie = [{ ...circle, plan: { ...circle.plan, id: "star" }, w: 60, h: 60 }];
    const v = validateSheetReport(report, expFor(lie, plan));
    expect(failed(v).join(" | ")).toMatch(/real outline and picture position/);
  });

  it("refuses to call a damaged file readable", async () => {
    const { bytes } = await file([qty(circle, 2)]);
    const truncated = await inspectPdf(bytes.subarray(0, bytes.length - 40));
    expect(truncated.readable).toBe(false);
    expect(truncated.error).toMatch(/startxref|%%EOF/);
    const notPdf = await inspectPdf(new TextEncoder().encode("hello"));
    expect(notPdf.readable).toBe(false);
    // corrupt an object offset: break the first "obj" keyword
    const text = new TextDecoder("latin1").decode(bytes);
    const at = text.indexOf("1 0 obj");
    const broken = bytes.slice();
    broken[at + 2] = 0x58;
    const b = await inspectPdf(broken);
    expect(b.readable).toBe(false);
  });
});

describe("poster PDFs", () => {
  const photo = (w: number, h: number) => opaquePhoto(w, h);
  const cfg = (patch: Partial<typeof DEFAULT_POSTER_CONFIG["frame"]> = {}, bleedMm = 0) => ({ ...structuredClone(DEFAULT_POSTER_CONFIG), bleedMm, frame: { ...DEFAULT_POSTER_CONFIG.frame, ...patch } });

  async function poster(art: Rgba, trimW: number, trimH: number, config = cfg(), maxDpi = 300) {
    const res = await buildPosterPdf({ title: "Test poster", trimWidthMm: trimW, trimHeightMm: trimH, art: { mode: "raster", raster: art }, config, maxDpi, createdAt: WHEN });
    const report = await inspectPdf(res.bytes);
    const layout = computePosterLayout(art.width / art.height, trimW, trimH, config);
    const frameOn = config.frame.enabled && config.frame.printed;
    const validation = validatePosterReport(report, { trimWidthMm: trimW, trimHeightMm: trimH, layout, rasterPx: { w: art.width, h: art.height }, vector: false, frame: frameOn ? { color: layout.background } : null });
    return { res, report, layout, validation };
  }

  // artwork pixels are 3 per mm of print size (76 dpi): above the 72 dpi floor, so these tests are about geometry
  it.each([
    ["1:1", 900, 900, 300, 300],
    ["3:4 portrait", 900, 1200, 300, 400],
    ["2:3 portrait", 1200, 1800, 400, 600],
    ["5:7", 1500, 2100, 500, 700],
    ["4:3 landscape", 1200, 900, 400, 300],
    ["A-series √2", 891, 1260, 297, 420],
  ])("%s: the page is exactly the print size, the picture exactly fills it, nothing is stretched", async (_name, aw, ah, tw, th) => {
    const art = photo(aw, ah);
    const { report, validation } = await poster(art, tw, th);
    expect(failed(validation)).toEqual([]);
    const page = report.pages[0];
    expect(page.widthMm).toBeCloseTo(tw, 2);
    expect(page.heightMm).toBeCloseTo(th, 2);
    expect(page.images).toHaveLength(1);
    expect(page.images[0].widthMm).toBeCloseTo(tw, 2);
    expect(page.images[0].heightMm).toBeCloseTo(th, 2);
    expect(page.strokes).toHaveLength(0);
    expect(page.text).toHaveLength(0);
  });

  it("adds the bleed around the trim size and marks the trim box", async () => {
    const { report, layout, validation } = await poster(photo(900, 1200), 300, 400, cfg({}, 3));
    expect(failed(validation)).toEqual([]);
    expect(layout.pageW).toBe(306);
    const page = report.pages[0];
    expect(page.widthMm).toBeCloseTo(306, 2);
    expect(page.heightMm).toBeCloseTo(406, 2);
    expect(page.trimBoxMm).toMatchObject({ x: expect.closeTo(3, 2), y: expect.closeTo(3, 2), w: expect.closeTo(300, 2), h: expect.closeTo(400, 2) });
  });

  it("prints no frame unless the frame was approved for print", async () => {
    // a frame configured for the mockup only (printed: false) must not reach the print file
    const mockupOnly = await poster(photo(900, 1200), 300, 400, cfg({ enabled: true, colorId: "black", printed: false, thickness: 8 }));
    expect(failed(mockupOnly.validation)).toEqual([]);
    expect(mockupOnly.layout.framePrinted).toBe(false);
    expect(mockupOnly.report.pages[0].images[0].widthMm).toBeCloseTo(300, 2);
    const fills = mockupOnly.report.pages[0].fills;
    expect(fills.every((f) => f.rgb && f.rgb.every((v) => v > 0.99))).toBe(true);
  });

  it.each([
    ["white", "#ffffff", 4],
    ["black", "#111111", 6],
    ["cream", "#f3ead6", 8],
    ["custom", "#2a6f4e", 5],
  ] as const)("prints a %s frame of the requested thickness, artwork inside, proportions kept", async (id, hex, pct) => {
    const config = cfg({ enabled: true, printed: true, colorId: id, color: hex, thicknessMode: "percent", thickness: pct, fit: "contain" });
    const { report, layout, validation } = await poster(photo(900, 1200), 300, 400, config);
    expect(failed(validation)).toEqual([]);
    expect(layout.framePrinted).toBe(true);
    const t = (pct / 100) * 300;
    expect(layout.frameMm).toBeCloseTo(t, 3);
    const im = report.pages[0].images[0];
    // 3:4 art inside a 3:4 frame area is smaller than the page by 2t on the width, and keeps its 3:4 shape
    expect(im.widthMm).toBeCloseTo(300 - 2 * t, 1);
    expect(im.widthMm / im.heightMm).toBeCloseTo(0.75, 2);
    const bg = report.pages[0].fills.find((f) => f.polys[0].length === 4 && Math.abs(Math.max(...f.polys[0].map((p) => p.x)) - 300) < 0.01);
    expect(bg?.rgb).toBeTruthy();
    const want = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)].map((v) => v / 255);
    bg!.rgb!.forEach((v, i) => expect(v).toBeCloseTo(want[i], 2));
  });

  it("fixed millimetre thickness is honoured and capped so the artwork never vanishes", async () => {
    const mm = await poster(photo(900, 1200), 300, 400, cfg({ enabled: true, printed: true, colorId: "black", thicknessMode: "mm", thickness: 12 }));
    expect(mm.layout.frameMm).toBe(12);
    const huge = await poster(photo(900, 1200), 300, 400, cfg({ enabled: true, printed: true, colorId: "black", thicknessMode: "mm", thickness: 500 }));
    expect(huge.layout.frameMm).toBeCloseTo(0.4 * 300, 3);
    expect(failed(huge.validation)).toEqual([]);
  });

  it("letterboxes art whose shape differs from the print size, with a warning, never stretching it", async () => {
    // 4:3 landscape art on a 3:4 portrait print
    const { report, layout, validation } = await poster(photo(1200, 900), 300, 400);
    expect(failed(validation)).toEqual([]);
    expect(layout.warnings.join(" ")).toMatch(/proportions differ/);
    const im = report.pages[0].images[0];
    expect(im.widthMm).toBeCloseTo(300, 2);
    expect(im.heightMm).toBeCloseTo(225, 2);
    expect(im.widthMm / im.heightMm).toBeCloseTo(4 / 3, 3);
  });

  it("fills the page in cover mode by cropping, and reports how much was lost", async () => {
    const config = cfg({ fit: "cover" });
    const { layout, report, validation } = await poster(photo(1600, 1200), 300, 400, config);
    expect(layout.warnings.join(" ")).toMatch(/trims about/);
    expect(layout.clip).toBeTruthy();
    expect(report.pages[0].images[0].heightMm).toBeGreaterThanOrEqual(400 - 0.01);
    expect(failed(validation)).toEqual([]);
  });

  it("limits resolution and warns when the artwork is too coarse for the print size", async () => {
    const coarse = await poster(photo(300, 400), 600, 800); // 300 px over 600 mm = 12.7 dpi
    expect(coarse.res.warnings.join(" ")).toMatch(/dpi at this print size/);
    expect(coarse.validation.ok).toBe(false);
    expect(coarse.validation.checks.find((c) => c.id === "dpi-hard")?.ok).toBe(false);
    const fine = await poster(photo(2400, 3200), 300, 400, cfg(), 300); // 203 dpi source: kept at its own resolution
    expect(fine.report.pages[0].images[0].widthPx).toBe(2400);
    const capped = await poster(photo(2400, 3200), 150, 200, cfg(), 300); // 406 dpi source: reduced to the 300 dpi cap
    expect(capped.report.pages[0].images[0].dpi).toBeLessThanOrEqual(301);
    expect(capped.report.pages[0].images[0].dpi).toBeGreaterThan(290);
  });

  it("keeps transparency as a soft mask instead of flattening it", async () => {
    const { report } = await poster(circleArt(900), 300, 300);
    expect(report.pages[0].images[0].hasSoftMask).toBe(true);
  });

  it("writes vector artwork as paths with no picture", async () => {
    const v = starVectorInner();
    const config = cfg({ enabled: true, printed: true, colorId: "cream", thickness: 6 });
    const res = await buildPosterPdf({ title: "Vector poster", trimWidthMm: 400, trimHeightMm: 400, art: { mode: "vector", ...v }, config, maxDpi: 300, createdAt: WHEN });
    const report = await inspectPdf(res.bytes);
    const layout = computePosterLayout(1, 400, 400, config);
    const validation = validatePosterReport(report, { trimWidthMm: 400, trimHeightMm: 400, layout, rasterPx: null, vector: true, frame: { color: layout.background } });
    expect(failed(validation)).toEqual([]);
    expect(report.pages[0].images).toHaveLength(0);
    const star = report.pages[0].fills.find((f) => f.rgb && Math.abs(f.rgb[0] - 0xe8 / 255) < 0.01);
    expect(star).toBeTruthy();
    const xs = star!.polys[0].map((p) => p.x);
    const inner = 400 - 2 * layout.frameMm;
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.894 * inner, 0);
  });

  it("is deterministic", async () => {
    const a = await poster(photo(900, 1200), 300, 400);
    const b = await poster(photo(900, 1200), 300, 400);
    expect(await sha256Hex(a.res.bytes)).toBe(await sha256Hex(b.res.bytes));
  });

  it("is caught when a frame appears that was not approved", async () => {
    const withFrame = cfg({ enabled: true, printed: true, colorId: "black", thickness: 5 });
    const file = await buildPosterPdf({ title: "x", trimWidthMm: 300, trimHeightMm: 400, art: { mode: "raster", raster: photo(900, 1200) }, config: withFrame, maxDpi: 300, createdAt: WHEN });
    const report = await inspectPdf(file.bytes);
    const layout = computePosterLayout(0.75, 300, 400, cfg());
    const v = validatePosterReport(report, { trimWidthMm: 300, trimHeightMm: 400, layout, rasterPx: { w: 900, h: 1200 }, vector: false, frame: null });
    expect(v.ok).toBe(false);
    expect(failed(v).join(" | ")).toMatch(/No frame is printed|placed where/);
  });
});
