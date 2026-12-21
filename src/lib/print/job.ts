/**
 * An order's production files, built from approved artwork: the sticker sheets (A4 and/or A3, with the
 * cut paths on their own layer), a cut-paths-only file, one PDF per poster size, and a summary. Every
 * file is read back through the independent inspector and checked before the job may call itself
 * ready — a layout that does not verify, a sticker that could not be placed, or a file that fails its
 * checks all keep `ok` false.
 */
import { sha256Hex } from "./deflate";
import { inspectPdf } from "./pdf/inspect";
import { buildPosterPdf, type PosterArt } from "./pdf/poster";
import { buildSheetPdf, type StickerPrintDesign } from "./pdf/sheet";
import { validatePosterReport, validateSheetReport, type SheetExpectation, type Validation } from "./pdf/validate";
import { computePosterLayout } from "./poster";
import { placementText, safeReference, slugPart, summariseSheets, summaryCsv, summaryPdf, type OrderSummary, type SummaryRow } from "./order";
import { planSheets, verifyPlan, type LayoutReport, type PlanDesign, type SheetPlan } from "./plan";
import { applyMatrix, polysBounds, type Box, type Matrix, type Poly } from "./polygon";
import type { StickerOutlines } from "./sticker";
import { SHEET_FORMATS, type PosterConfig, type PrintSettings, type SheetChoice, type SheetFormatId } from "./types";
import { frameColorHex } from "./poster";

export interface StickerJobDesign {
  id: string;
  label: string;
  sizeLabel: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
  /** Outlines built with `keepoutMm` ≥ `jobKeepoutMm(settings, bleedMm)`. */
  outlines: StickerOutlines;
  borderColor: string;
  art: StickerPrintDesign["art"];
}

export interface PosterJobItem {
  id: string;
  label: string;
  sizeLabel: string;
  quantity: number;
  trimWidthMm: number;
  trimHeightMm: number;
  art: PosterArt;
  config: PosterConfig;
}

export interface JobInput {
  reference: string;
  createdAt: string;
  sheetChoice: SheetChoice;
  settings: PrintSettings;
  stickers: StickerJobDesign[];
  posters: PosterJobItem[];
  /** Lines the caller could not turn into artwork (no approved version, unknown size…). */
  unprocessable?: Array<{ design: string; reason: string }>;
}

export type JobFileKind = "stickers" | "cutlines" | "poster" | "summary" | "summary-csv";

export interface JobFile {
  name: string;
  kind: JobFileKind;
  format?: SheetFormatId;
  mime: string;
  bytes: Uint8Array;
  pages: number;
  sha256: string;
  validation: Validation | null;
  warnings: string[];
}

export interface JobOutput {
  ok: boolean;
  files: JobFile[];
  summary: OrderSummary;
  plan: SheetPlan | null;
  layout: LayoutReport | null;
  /** Everything wrong, in plain words, in the order it should be fixed. */
  problems: string[];
  warnings: string[];
}

/** The box of a design's artwork silhouette once the placement's rotation and position are applied (sheet mm, y down). */
export const placedArtworkBox = (artwork: Poly[], matrix: Matrix): Box => polysBounds(artwork.map((poly) => poly.map((pt) => applyMatrix(matrix, pt))));

/** How far a sticker's keep-out zone has to reach beyond its cut path: half the spacing, or the printed bleed if more. */
export const jobKeepoutMm = (settings: Pick<PrintSettings, "minSpacingMm">, bleedMm: number) => Math.max(bleedMm, settings.minSpacingMm / 2);

export const rotationList = (s: Pick<PrintSettings, "allowRotation" | "rotationStepDeg">): number[] => (s.allowRotation ? Array.from({ length: Math.round(360 / s.rotationStepDeg) }, (_, i) => i * s.rotationStepDeg) : [0]);

async function fileOf(name: string, kind: JobFileKind, mime: string, bytes: Uint8Array, pages: number, validation: Validation | null, warnings: string[], format?: SheetFormatId): Promise<JobFile> {
  return { name, kind, format, mime, bytes, pages, sha256: await sha256Hex(bytes), validation, warnings };
}

const failedChecks = (v: Validation) => v.checks.filter((c) => !c.ok && c.severity === "error").map((c) => `${c.label}${c.detail ? ` (${c.detail})` : ""}`);

/** `onProgress` hears what is being built, so a long job can show where it is. */
export async function buildJob(input: JobInput, onProgress?: (message: string) => void): Promise<JobOutput> {
  const say = (m: string) => onProgress?.(m);
  const ref = safeReference(input.reference);
  const { settings } = input;
  const files: JobFile[] = [];
  const problems: string[] = [];
  const warnings: string[] = [];
  const rows: SummaryRow[] = [];
  const unprocessed: Array<{ design: string; reason: string }> = [...(input.unprocessable ?? [])];
  let plan: SheetPlan | null = null;
  let layout: LayoutReport | null = null;

  // ---- sticker sheets ---------------------------------------------------------------------
  const stickers = input.stickers.filter((d) => d.quantity > 0);
  if (stickers.length) {
    // every design's keep-out zone must have been built for the same spacing, and not less than the job's
    const keepoutMm = stickers[0].outlines.keepoutMm;
    const mismatched = stickers.filter((d) => Math.abs(d.outlines.keepoutMm - keepoutMm) > 1e-6);
    if (mismatched.length) problems.push(`The outlines of ${mismatched.map((d) => d.label).join(", ")} were built for a different sticker spacing: rebuild them before laying out the sheets.`);
    if (keepoutMm < settings.minSpacingMm / 2 - 1e-6) problems.push(`The outlines were built for ${(keepoutMm * 2).toFixed(1)} mm spacing but the job needs ${settings.minSpacingMm} mm: rebuild them.`);
    const planDesigns: PlanDesign[] = stickers.map((d) => ({ id: d.id, label: d.label, quantity: d.quantity, cutline: d.outlines.cutlineFlat, keepout: d.outlines.keepout }));
    const opts = { marginMm: settings.marginMm, minSpacingMm: settings.minSpacingMm, keepoutMm, rotations: rotationList(settings) };
    say("Packing the stickers onto sheets…");
    plan = planSheets(planDesigns, input.sheetChoice, opts);
    layout = verifyPlan(plan, planDesigns, opts);
    if (!layout.ok) problems.push(...layout.issues.map((i) => `Layout check failed: ${i.message}`));
    for (const u of plan.unplaced) {
      const d = stickers.find((x) => x.id === u.designId);
      unprocessed.push({ design: d?.label ?? u.designId, reason: `${u.copies} sticker(s) could not be placed: ${u.reason}` });
    }

    const designMap = new Map(stickers.map((d) => [d.id, { id: d.id, label: d.label, widthMm: d.widthMm, heightMm: d.heightMm, outlines: d.outlines, borderColor: d.borderColor, art: d.art } satisfies StickerPrintDesign]));
    const expDesigns = new Map(stickers.map((d) => [d.id, { label: d.label, widthMm: d.widthMm, heightMm: d.heightMm, cutlineFlat: d.outlines.cutlineFlat, borderColor: d.borderColor, art: d.art.mode }]));
    for (const id of ["A4", "A3"] as const) {
      const sheets = plan.sheets.filter((s) => s.format.id === id);
      if (!sheets.length) continue;
      const format = SHEET_FORMATS[id];
      for (const kind of ["production", "cutlines"] as const) {
        say(`Writing the ${id} ${kind === "cutlines" ? "cutline" : "production"} PDF (${sheets.length} sheet${sheets.length === 1 ? "" : "s"})…`);
        const res = await buildSheetPdf({ reference: ref, format, sheets, designs: designMap, settings, createdAt: input.createdAt, kind });
        const report = await inspectPdf(res.bytes);
        const exp: SheetExpectation = {
          kind,
          format,
          marginMm: settings.marginMm,
          minSpacingMm: settings.minSpacingMm,
          cutline: settings.cutline,
          slug: settings.slug,
          pages: sheets.map((s) => s.placements.map((p) => ({ designId: p.designId, artBox: placedArtworkBox(designMap.get(p.designId)!.outlines.artwork, p.matrix) }))),
          designs: expDesigns,
        };
        const validation = validateSheetReport(report, exp);
        const name = `${ref}-Stickers-${id}${kind === "cutlines" ? "-cutlines" : ""}.pdf`;
        files.push(await fileOf(name, kind === "cutlines" ? "cutlines" : "stickers", "application/pdf", res.bytes, res.pages, validation, res.warnings, id));
        if (!validation.ok) problems.push(`${name} failed its checks: ${failedChecks(validation).slice(0, 4).join("; ")}`);
        if (kind === "production") warnings.push(...res.warnings.map((w) => `${name}: ${w}`));
      }
    }
    for (const d of stickers) {
      const where = placementText(d.id, plan.sheets);
      rows.push({
        design: d.label,
        kind: "sticker",
        sizeLabel: d.sizeLabel,
        // the finished sticker (cut path box), which is what is measured and sold
        widthMm: d.outlines.bounds.maxX - d.outlines.bounds.minX,
        heightMm: d.outlines.bounds.maxY - d.outlines.bounds.minY,
        quantity: d.quantity,
        placed: where.count,
        placement: where.text || "not placed",
        problem: where.count < d.quantity ? `${d.quantity - where.count} not placed` : undefined,
      });
    }
  }

  // ---- posters: one PDF per size and variant, never combined -------------------------------------
  for (const p of input.posters.filter((x) => x.quantity > 0)) {
    const name = `${ref}-Poster-${slugPart(p.label)}-${slugPart(p.sizeLabel)}.pdf`;
    say(`Writing the poster PDF ${name}…`);
    try {
      const res = await buildPosterPdf({ title: `${ref} ${p.label} ${p.sizeLabel}`, trimWidthMm: p.trimWidthMm, trimHeightMm: p.trimHeightMm, art: p.art, config: p.config, maxDpi: settings.maxDpi, createdAt: input.createdAt });
      const report = await inspectPdf(res.bytes);
      const aspect = p.art.mode === "raster" ? p.art.raster.width / p.art.raster.height : p.art.width / p.art.height;
      const layoutExp = computePosterLayout(aspect, p.trimWidthMm, p.trimHeightMm, p.config);
      const validation = validatePosterReport(report, {
        trimWidthMm: p.trimWidthMm,
        trimHeightMm: p.trimHeightMm,
        layout: layoutExp,
        rasterPx: p.art.mode === "raster" ? { w: Math.round(report.pages[0]?.images[0]?.widthPx ?? p.art.raster.width), h: Math.round(report.pages[0]?.images[0]?.heightPx ?? p.art.raster.height) } : p.art.mode === "jpeg" ? { w: p.art.width, h: p.art.height } : null,
        vector: p.art.mode === "vector",
        frame: layoutExp.framePrinted ? { color: frameColorHex(p.config.frame) } : null,
      });
      files.push(await fileOf(name, "poster", "application/pdf", res.bytes, 1, validation, res.warnings));
      if (!validation.ok) problems.push(`${name} failed its checks: ${failedChecks(validation).slice(0, 4).join("; ")}`);
      warnings.push(...res.warnings.map((w) => `${name}: ${w}`));
      rows.push({ design: p.label, kind: "poster", sizeLabel: p.sizeLabel, widthMm: p.trimWidthMm, heightMm: p.trimHeightMm, quantity: p.quantity, placed: p.quantity, placement: name, problem: validation.ok ? undefined : "failed its checks" });
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      unprocessed.push({ design: `${p.label} ${p.sizeLabel}`, reason });
      rows.push({ design: p.label, kind: "poster", sizeLabel: p.sizeLabel, widthMm: p.trimWidthMm, heightMm: p.trimHeightMm, quantity: p.quantity, placed: 0, placement: "not produced", problem: reason });
    }
  }

  for (const u of unprocessed) problems.push(`Not processed automatically — ${u.design}: ${u.reason}`);

  // ---- summary --------------------------------------------------------------------------------
  const summary: OrderSummary = {
    reference: ref,
    createdAt: input.createdAt,
    rows,
    sheets: plan ? summariseSheets(plan) : [],
    totalSheets: plan?.sheets.length ?? 0,
    paperUnits: plan?.paperUnits ?? 0,
    strategy: plan ? (plan.strategy === "mixed" ? "A3 sheets plus A4 for the rest" : `${plan.strategy} only`) : "no stickers",
    files: files.map((f) => ({ name: f.name, pages: f.pages, valid: f.validation?.ok ?? true })),
    unprocessed,
  };
  say("Writing the order summary…");
  const pdf = await summaryPdf(summary);
  files.push(await fileOf(`${ref}-Summary.pdf`, "summary", "application/pdf", pdf, 1, null, []));
  files.push(await fileOf(`${ref}-Summary.csv`, "summary-csv", "text/csv", new TextEncoder().encode(summaryCsv(summary)), 1, null, []));
  return { ok: problems.length === 0 && (files.some((f) => f.kind === "stickers" || f.kind === "poster")), files, summary, plan, layout, problems, warnings };
}
