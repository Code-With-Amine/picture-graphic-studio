import { beforeAll, describe, expect, it } from "vitest";
import { buildOrderMessage } from "@/lib/whatsapp";
import { buildJob, jobKeepoutMm, rotationList, type JobInput, type PosterJobItem, type StickerJobDesign } from "@/lib/print/job";
import { parseOrderMessage, safeReference, splitVariantLabel, summaryCsv } from "@/lib/print/order";
import { OUTLINE_ALGORITHM, outlineFingerprint, prepareSticker } from "@/lib/print/prepare";
import { inspectPdf } from "@/lib/print/pdf/inspect";
import { buildStickerOutlines } from "@/lib/print/sticker";
import { DEFAULT_POSTER_CONFIG, DEFAULT_PRINT_SETTINGS, DEFAULT_STICKER_CONFIG, type PrintSettings, type StickerConfig } from "@/lib/print/types";
import { barArt, characterArt, circleArt, opaquePhoto, starArt, starVectorInner } from "./fixtures";
import type { Rgba } from "../vector/harness";

const SETTINGS: PrintSettings = DEFAULT_PRINT_SETTINGS;
const WHEN = "2026-12-20T10:00:00Z";
const KEEPOUT = jobKeepoutMm(SETTINGS, DEFAULT_STICKER_CONFIG.bleedMm);

function sticker(id: string, label: string, art: Rgba, widthMm: number, quantity: number, cfg: Partial<StickerConfig> = {}): StickerJobDesign {
  const config = { ...DEFAULT_STICKER_CONFIG, ...cfg };
  const heightMm = (widthMm * art.height) / art.width;
  const outlines = buildStickerOutlines(art, widthMm, heightMm, config, { keepoutMm: jobKeepoutMm(SETTINGS, config.bleedMm) });
  return { id, label, sizeLabel: `${Math.round(widthMm)} mm`, widthMm, heightMm, quantity, outlines, borderColor: config.borderColor, art: { mode: "raster", raster: art } };
}

const job = (stickers: StickerJobDesign[], posters: PosterJobItem[] = [], choice: JobInput["sheetChoice"] = "auto", settings = SETTINGS): JobInput => ({ reference: "1234", createdAt: WHEN, sheetChoice: choice, settings, stickers, posters });

let star: StickerJobDesign;
let circle: StickerJobDesign;
let character: StickerJobDesign;
let bar: StickerJobDesign;

beforeAll(() => {
  star = sticker("star", "Gold star", starArt(700), 60, 1);
  circle = sticker("circle", "Red dot", circleArt(600), 50, 1);
  character = sticker("character", "Purple friend", characterArt(800), 70, 1);
  bar = sticker("bar", "Ruler", barArt(1200), 120, 1);
});
const qty = (d: StickerJobDesign, n: number): StickerJobDesign => ({ ...d, quantity: n });
const names = (o: Awaited<ReturnType<typeof buildJob>>) => o.files.map((f) => f.name);
const sheetsOf = (o: Awaited<ReturnType<typeof buildJob>>, fmt: string) => o.files.find((f) => f.kind === "stickers" && f.format === fmt);

describe("order → production files", () => {
  it("one design, several copies: a valid A4 sheet file with the exact order file names", async () => {
    const out = await buildJob(job([qty(star, 8)]));
    expect(out.problems).toEqual([]);
    expect(out.ok).toBe(true);
    expect(names(out)).toEqual(["Order-1234-Stickers-A4.pdf", "Order-1234-Stickers-A4-cutlines.pdf", "Order-1234-Summary.pdf", "Order-1234-Summary.csv"]);
    expect(out.plan?.strategy).toBe("A4");
    expect(out.summary.totalSheets).toBe(1);
    expect(out.summary.rows[0]).toMatchObject({ design: "Gold star", quantity: 8, placed: 8 });
    const f = sheetsOf(out, "A4")!;
    expect(f.validation?.ok).toBe(true);
    expect(f.validation?.measured.stickers).toBe(8);
    expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("several designs of different sizes share the sheets, each with the right quantity", async () => {
    const out = await buildJob(job([qty(star, 4), qty(circle, 6), qty(character, 3), qty(bar, 2)]));
    expect(out.ok).toBe(true);
    const total = out.files.filter((f) => f.kind === "stickers").reduce((s, f) => s + (f.validation?.measured.stickers ?? 0), 0);
    expect(total).toBe(15);
    expect(out.summary.rows.map((r) => [r.design, r.quantity, r.placed])).toEqual([
      ["Gold star", 4, 4],
      ["Red dot", 6, 6],
      ["Purple friend", 3, 3],
      ["Ruler", 2, 2],
    ]);
    // every row says where its stickers are
    for (const r of out.summary.rows) expect(r.placement).toMatch(/A[34] #1 ×\d+/);
  });

  it("builds one sheet from raster and vector designs and every check passes", async () => {
    // found in the browser: an order that mixes a traced (vector) design with picture designs
    const vecStar: StickerJobDesign = { ...sticker("star-v", "Gold star (vector)", starArt(700), 60, 4), art: { mode: "vector", ...starVectorInner() } };
    const out = await buildJob(job([qty(circle, 5), vecStar, qty(character, 3)]));
    expect(out.problems).toEqual([]);
    expect(out.ok).toBe(true);
    const f = sheetsOf(out, "A4")!;
    expect(f.validation!.ok).toBe(true);
    expect(f.validation!.measured.stickers).toBe(12);
    expect(f.validation!.checks.filter((c) => c.id.startsWith("vector-")).every((c) => c.ok)).toBe(true);
    const report = await inspectPdf(f.bytes);
    expect(report.pages[0].images).toHaveLength(8); // the raster designs only: vector art is drawn as paths
  });

  it("chooses A3 when the artwork does not fit A4, and says so in the file", async () => {
    const big = sticker("big", "Big print", circleArt(900), 200, 2); // 200 mm + border does not fit A4's 190 mm usable width
    const out = await buildJob(job([big]));
    expect(out.problems).toEqual([]);
    expect(out.plan?.strategy).toBe("A3");
    expect(out.files.some((f) => f.name === "Order-1234-Stickers-A3.pdf")).toBe(true);
    expect(out.files.some((f) => f.name.includes("A4"))).toBe(false);
    const report = await inspectPdf(sheetsOf(out, "A3")!.bytes);
    expect(report.pages[0].widthMm).toBeCloseTo(297, 2);
    expect(report.pages[0].heightMm).toBeCloseTo(420, 2);
  });

  it("uses more sheets when one is not enough, and the summary adds them up", async () => {
    const out = await buildJob(job([qty(circle, 60)], [], "A4"));
    expect(out.ok).toBe(true);
    expect(out.summary.totalSheets).toBeGreaterThan(1);
    expect(out.summary.sheets).toEqual([{ format: "A4", count: out.summary.totalSheets }]);
    const f = sheetsOf(out, "A4")!;
    expect(f.pages).toBe(out.summary.totalSheets);
    expect(f.validation?.measured.stickers).toBe(60);
    // the per-design placement lists every sheet used
    expect(out.summary.rows[0].placement.split(",").length).toBe(out.summary.totalSheets);
  });

  it("honours an explicit A3 choice", async () => {
    const out = await buildJob(job([qty(circle, 10)], [], "A3"));
    expect(out.ok).toBe(true);
    expect(out.plan?.strategy).toBe("A3");
    expect(names(out)).toContain("Order-1234-Stickers-A3.pdf");
  });

  it("reports what it could not place instead of silently dropping it", async () => {
    const huge = sticker("huge", "Giant", circleArt(900), 500, 1); // larger than an A3 sheet
    const out = await buildJob(job([qty(star, 3), huge]));
    expect(out.ok).toBe(false);
    expect(out.summary.unprocessed.map((u) => u.design)).toContain("Giant");
    expect(out.problems.join(" ")).toMatch(/Not processed automatically — Giant/);
    // the rest of the order was still produced and checked
    expect(sheetsOf(out, "A4")?.validation?.ok).toBe(true);
    expect(out.summary.rows.find((r) => r.design === "Giant")?.problem).toMatch(/not placed/);
  });

  it("carries lines the caller could not match through to the summary", async () => {
    const out = await buildJob({ ...job([qty(star, 2)]), unprocessable: [{ design: "Mystery sticker", reason: "no approved artwork" }] });
    expect(out.ok).toBe(false);
    expect(out.summary.unprocessed).toEqual([{ design: "Mystery sticker", reason: "no approved artwork" }]);
  });

  it("makes a separate PDF for every poster size and variant — never two sizes on one page", async () => {
    const art = { mode: "raster" as const, raster: { width: 1800, height: 2400, data: opaquePhoto(1800, 2400).data } };
    const posters: PosterJobItem[] = [
      { id: "p-a3", label: "Sunrise", sizeLabel: "A3", quantity: 2, trimWidthMm: 297, trimHeightMm: 420, art, config: { ...DEFAULT_POSTER_CONFIG, frame: { ...DEFAULT_POSTER_CONFIG.frame, fit: "contain" } } },
      { id: "p-30x40", label: "Sunrise", sizeLabel: "30x40 cm", quantity: 1, trimWidthMm: 300, trimHeightMm: 400, art, config: { ...DEFAULT_POSTER_CONFIG, frame: { ...DEFAULT_POSTER_CONFIG.frame, fit: "contain" } } },
      { id: "p-framed", label: "Sunrise", sizeLabel: "50x70 cm black", quantity: 1, trimWidthMm: 500, trimHeightMm: 700, art, config: { ...DEFAULT_POSTER_CONFIG, frame: { ...DEFAULT_POSTER_CONFIG.frame, enabled: true, printed: true, colorId: "black", thickness: 4, fit: "contain" } } },
    ];
    const out = await buildJob(job([], posters));
    const posterFiles = out.files.filter((f) => f.kind === "poster");
    expect(posterFiles.map((f) => f.name)).toEqual(["Order-1234-Poster-Sunrise-A3.pdf", "Order-1234-Poster-Sunrise-30x40-cm.pdf", "Order-1234-Poster-Sunrise-50x70-cm-black.pdf"]);
    for (const f of posterFiles) {
      expect(f.pages).toBe(1);
      expect(f.validation?.ok, f.name + JSON.stringify(f.validation?.checks.filter((c) => !c.ok))).toBe(true);
    }
    const dims = await Promise.all(posterFiles.map(async (f) => (await inspectPdf(f.bytes)).pages[0]));
    expect(dims.map((p) => [Math.round(p.widthMm), Math.round(p.heightMm)])).toEqual([[297, 420], [300, 400], [500, 700]]);
    // the framed one prints its frame; the others print none
    expect(dims[2].fills.some((f) => f.rgb && f.rgb.every((v) => v < 0.1))).toBe(true);
    expect(dims[0].fills.every((f) => f.rgb && f.rgb.every((v) => v > 0.99))).toBe(true);
    expect(out.summary.rows.filter((r) => r.kind === "poster").map((r) => r.quantity)).toEqual([2, 1, 1]);
    expect(out.ok).toBe(true);
  });

  it("builds sticker sheets and posters in one job", async () => {
    const art = { mode: "raster" as const, raster: { width: 1200, height: 1600, data: opaquePhoto(1200, 1600).data } };
    const out = await buildJob(job([qty(star, 5)], [{ id: "p", label: "Sunrise", sizeLabel: "A4", quantity: 1, trimWidthMm: 210, trimHeightMm: 297, art, config: { ...DEFAULT_POSTER_CONFIG, frame: { ...DEFAULT_POSTER_CONFIG.frame, fit: "contain" } } }]));
    expect(out.ok).toBe(true);
    expect(names(out)).toEqual(["Order-1234-Stickers-A4.pdf", "Order-1234-Stickers-A4-cutlines.pdf", "Order-1234-Poster-Sunrise-A4.pdf", "Order-1234-Summary.pdf", "Order-1234-Summary.csv"]);
  });

  it("refuses to call a job ready when a file fails its checks (spacing below what the outlines were built for)", async () => {
    const tight: PrintSettings = { ...SETTINGS, minSpacingMm: 6 }; // outlines were built for 3 mm
    const out = await buildJob(job([qty(star, 5)], [], "A4", tight));
    expect(out.ok).toBe(false);
    expect(out.problems.join(" ")).toMatch(/built for 3\.0 mm spacing but the job needs 6 mm/);
  });

  it("keeps the summary files consistent with the job", async () => {
    const out = await buildJob(job([qty(star, 3), qty(circle, 2)]));
    const csv = new TextDecoder().decode(out.files.find((f) => f.kind === "summary-csv")!.bytes);
    expect(csv).toBe(summaryCsv(out.summary));
    expect(csv.split("\r\n")[0]).toBe("Design,Type,Size,Width mm,Height mm,Quantity,Placed,Placement,Problem");
    // the summary reports the FINISHED sticker: the box of its cut path, border included
    const box = (d: typeof star) => [d.outlines.bounds.maxX - d.outlines.bounds.minX, d.outlines.bounds.maxY - d.outlines.bounds.minY].map((n) => n.toFixed(2)).join(",");
    expect(csv).toContain(`Gold star,sticker,60 mm,${box(star)},3,3,A4 #1 ×3,`);
    const pdf = await inspectPdf(out.files.find((f) => f.name.endsWith("Summary.pdf"))!.bytes);
    expect(pdf.readable).toBe(true);
    const text = pdf.pages[0].text.map((t) => t.text).join("\n");
    expect(text).toContain("PRINT ORDER SUMMARY  Order-1234");
    expect(text).toContain("Gold star");
    expect(text).toContain("Order-1234-Stickers-A4.pdf");
  });

  it("is repeatable: the same order gives byte-identical files", async () => {
    const a = await buildJob(job([qty(star, 5), qty(circle, 4)]));
    const b = await buildJob(job([qty(star, 5), qty(circle, 4)]));
    expect(a.files.map((f) => f.sha256)).toEqual(b.files.map((f) => f.sha256));
  });

  it("respects the rotation settings", async () => {
    expect(rotationList({ allowRotation: false, rotationStepDeg: 90 })).toEqual([0]);
    expect(rotationList({ allowRotation: true, rotationStepDeg: 90 })).toEqual([0, 90, 180, 270]);
    expect(rotationList({ allowRotation: true, rotationStepDeg: 45 })).toHaveLength(8);
    const none = await buildJob(job([qty(star, 6)], [], "A4", { ...SETTINGS, allowRotation: false }));
    const report = await inspectPdf(sheetsOf(none, "A4")!.bytes);
    for (const im of report.pages[0].images) expect(Math.abs(im.rotationDeg)).toBeLessThan(0.01);
  });
});

describe("sticker preparation", () => {
  it("prepares a transparent PNG: trims empty canvas, sizes the box, builds outlines", () => {
    const art = circleArt(800); // the disc covers 80 % of the canvas
    const res = prepareSticker({ source: "transparent", raster: art, widthMm: 40, config: DEFAULT_STICKER_CONFIG, keepoutMm: KEEPOUT });
    expect(res.artwork.width).toBeLessThan(800);
    expect(res.artwork.width / res.artwork.height).toBeCloseTo(1, 2);
    expect(res.heightMm).toBeCloseTo(40, 1);
    expect(res.notes.join(" ")).toMatch(/trimmed/);
    expect(res.outlines.stats.pieces).toBe(1);
    expect(res.alpha.verdict).toBe("cutout");
    // the cut path is 2 mm border + 0.5 mm margin out from a 40 mm disc: about 45 mm across
    const b = res.outlines.bounds;
    expect(b.maxX - b.minX).toBeCloseTo(40 * 0.99 + 5, 0);
  });

  it("keeps a whole opaque image as a rectangle with a clean outline around its outer size", () => {
    const photo = opaquePhoto(600, 400);
    const res = prepareSticker({ source: "whole-image", raster: { width: 600, height: 400, data: photo.data }, widthMm: 90, config: DEFAULT_STICKER_CONFIG, keepoutMm: KEEPOUT });
    expect(res.heightMm).toBeCloseTo(60, 2);
    expect(res.artwork.data.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
    const b = res.outlines.bounds;
    // 90 × 60 box + 2.5 mm each side
    expect(b.maxX - b.minX).toBeCloseTo(95, 0);
    expect(b.maxY - b.minY).toBeCloseTo(65, 0);
    expect(res.outlines.cutline).toHaveLength(1);
  });

  it("rounds the corners of a whole-image sticker when asked", () => {
    const photo = opaquePhoto(400, 400);
    const res = prepareSticker({ source: "whole-image", raster: { width: 400, height: 400, data: photo.data }, widthMm: 60, config: { ...DEFAULT_STICKER_CONFIG, borderMm: 0, cutMarginMm: 0 }, cornerMm: 10, keepoutMm: KEEPOUT });
    expect(res.artwork.data[3]).toBeLessThan(10); // the very corner is clear
    expect(res.artwork.data[(200 * 400 + 200) * 4 + 3]).toBe(255);
    expect(res.artwork.data[(200 * 400) * 4 + 3]).toBe(255); // the middle of the left edge is not rounded
    const square = prepareSticker({ source: "whole-image", raster: { width: 400, height: 400, data: photo.data }, widthMm: 60, config: { ...DEFAULT_STICKER_CONFIG, borderMm: 0, cutMarginMm: 0 }, keepoutMm: KEEPOUT });
    expect(res.outlines.stats.cutAreaMm2).toBeLessThan(square.outlines.stats.cutAreaMm2 - 15);
  });

  it("refuses a picture with no artwork", () => {
    expect(() => prepareSticker({ source: "transparent", raster: { width: 10, height: 10, data: new Uint8ClampedArray(400) }, widthMm: 30, config: DEFAULT_STICKER_CONFIG, keepoutMm: KEEPOUT })).toThrow(/no artwork/);
  });

  it("fingerprints the cut path so a rebuilt outline can be compared with the approved one", async () => {
    const a = prepareSticker({ source: "transparent", raster: starArt(600), widthMm: 50, config: DEFAULT_STICKER_CONFIG, keepoutMm: KEEPOUT });
    const b = prepareSticker({ source: "transparent", raster: starArt(600), widthMm: 50, config: DEFAULT_STICKER_CONFIG, keepoutMm: KEEPOUT });
    const fa = await outlineFingerprint(a.outlines);
    expect(fa).toBe(await outlineFingerprint(b.outlines));
    const bigger = prepareSticker({ source: "transparent", raster: starArt(600), widthMm: 50, config: { ...DEFAULT_STICKER_CONFIG, borderMm: 3 }, keepoutMm: KEEPOUT });
    expect(await outlineFingerprint(bigger.outlines)).not.toBe(fa);
    expect(OUTLINE_ALGORITHM).toBe(1);
  });
});

describe("order messages", () => {
  const input = {
    storeName: "StreamSphere",
    customer: { name: "Test", phone: "0", city: "x", address: "y" },
    lines: [
      { name: "Gold star sticker", variantLabel: "6 cm · Vinyl", quantity: 5, unitPriceCents: 1500, url: "https://shop.example/p/star" },
      { name: "Sunrise poster", variantLabel: "A3 · Matte 250 g", quantity: 2, unitPriceCents: 8000 },
      { name: "Custom artwork", variantLabel: "", quantity: 1, unitPriceCents: 0, priceOnRequest: true, personalised: { kind: "sticker", note: "my dog" } },
    ],
  };

  it("reads back the items from a message the shop built, quantities and all", () => {
    const parsed = parseOrderMessage(buildOrderMessage(input));
    expect(parsed).toEqual([
      { index: 1, name: "Gold star sticker", variantLabel: "6 cm · Vinyl", quantity: 5, personalised: false },
      { index: 2, name: "Sunrise poster", variantLabel: "A3 · Matte 250 g", quantity: 2, personalised: false },
      { index: 3, name: "Custom artwork", variantLabel: "", quantity: 1, personalised: true },
    ]);
    expect(parseOrderMessage(buildOrderMessage(input, { compact: true }))).toHaveLength(3);
  });

  it("ignores everything that is not an item and survives odd input", () => {
    expect(parseOrderMessage("hello\nthere\n\n- nothing")).toEqual([]);
    expect(parseOrderMessage("")).toEqual([]);
    expect(parseOrderMessage("1. *Only*\n   3 × 10.00 MAD = 30.00 MAD")).toEqual([{ index: 1, name: "Only", variantLabel: "", quantity: 3, personalised: false }]);
  });

  it("splits a variant label into size and material", () => {
    expect(splitVariantLabel("A3 · Matte 250 g")).toEqual({ size: "A3", material: "Matte 250 g" });
    expect(splitVariantLabel("6 cm")).toEqual({ size: "6 cm", material: "" });
  });

  it("makes safe file references", () => {
    expect(safeReference("1234")).toBe("Order-1234");
    expect(safeReference("Order 1234")).toBe("Order-1234");
    expect(safeReference("../../etc/passwd")).toBe("etc-passwd");
    expect(safeReference("   ")).toBe("Order");
  });
});
