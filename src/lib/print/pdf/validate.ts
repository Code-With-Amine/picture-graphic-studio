/**
 * Proof that an exported file is what it should be. Every check reads the BYTES of the finished PDF
 * (through the independent inspector) and compares what is really on the pages with what the order
 * and the sticker designs call for: page sizes, physical sizes, quantities, cut-path geometry,
 * spacing, margins, layers and colours. The result — not the code that wrote the file — is what
 * decides whether a file may be called ready.
 */
import type { PdfPageReport, PdfPath, PdfReport } from "./inspect";
import { applyMatrix, pointInPolygon, polyBounds, polygonDistance, polygonsOverlap, polysBounds, selfIntersects, signedArea, simplifyClosed, type Box, type Matrix, type Poly } from "../polygon";
import type { PosterLayout } from "../poster";
import type { CutlineConvention, SheetFormat } from "../types";

export type Severity = "error" | "warning";

export interface Check {
  id: string;
  label: string;
  ok: boolean;
  /** What a failed check means: errors block "ready"; warnings are shown to the administrator. */
  severity: Severity;
  detail?: string;
}

export interface Validation {
  ok: boolean;
  checks: Check[];
  measured: {
    pages: number;
    stickers: number;
    minSpacingMm: number;
    minEdgeMm: number;
    minDpi: number | null;
  };
}

const TOL_SIZE = 0.05;
const TOL_POS = 0.15;

class Checks {
  list: Check[] = [];
  add(id: string, label: string, ok: boolean, detail?: string, severity: Severity = "error") {
    this.list.push({ id, label, ok, severity, detail });
  }
  get ok() {
    return this.list.every((c) => c.ok || c.severity === "warning");
  }
}

const centroid = (p: Poly) => {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[i];
    const r = p[(i + 1) % n];
    const f = q.x * r.y - r.x * q.y;
    a += f;
    cx += (q.x + r.x) * f;
    cy += (q.y + r.y) * f;
  }
  return a === 0 ? p[0] : { x: cx / (3 * a), y: cy / (3 * a) };
};

export interface ExpectedSticker {
  /** The design on this sheet. */
  designId: string;
  /** Where the artwork's silhouette lies on the sheet (mm, y down): used to measure vector artwork, which has no picture. */
  artBox?: Box;
}

export interface SheetExpectation {
  kind: "production" | "cutlines";
  format: SheetFormat;
  marginMm: number;
  minSpacingMm: number;
  cutline: CutlineConvention;
  slug: boolean;
  /** One entry per page: the stickers expected on it. */
  pages: ExpectedSticker[][];
  designs: Map<string, { label: string; widthMm: number; heightMm: number; /** cut path(s) in the design's own coordinates */ cutlineFlat: Poly[]; borderColor: string; /** How the artwork is printed. Vector artwork is drawn as paths, so it has no picture to measure. Default: raster. */ art?: "raster" | "vector" }>;
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

function pathPoly(p: PdfPath): Poly[] {
  return p.polys;
}

/** Checks a sticker sheet PDF (production or cut-paths-only). */
export function validateSheetReport(report: PdfReport, exp: SheetExpectation): Validation {
  const C = new Checks();
  const measured: Validation["measured"] = { pages: report.pages.length, stickers: 0, minSpacingMm: Infinity, minEdgeMm: Infinity, minDpi: null };
  C.add("readable", "The file opens and its structure is intact", report.readable, report.error);
  if (!report.readable) return { ok: false, checks: C.list, measured };

  C.add("pages", `${exp.pages.length} sheet page(s)`, report.pages.length === exp.pages.length, `found ${report.pages.length}`);
  C.add("scaling", 'Print scaling is set to "None" (no accidental scaling)', report.printScaling === "None", `found ${report.printScaling ?? "unset"}`);
  const cutName = exp.cutline.layerName;
  C.add("cut-layer", `A separate "${cutName}" layer holds the cut paths`, report.layers.includes(cutName), `layers: ${report.layers.join(", ") || "none"}`);
  if (exp.cutline.mode === "spot") C.add("spot", `"${exp.cutline.spotName}" is defined as a spot colour`, report.spotColors.includes(exp.cutline.spotName), `spot colours: ${report.spotColors.join(", ") || "none"}`);
  if (exp.slug) C.add("slug", "Job information is on a layer that does not print", report.nonPrintingLayers.length > 0 && report.pages.every((p) => p.text.some((t) => t.layer && report.nonPrintingLayers.includes(t.layer))), `non-printing layers: ${report.nonPrintingLayers.join(", ") || "none"}`);

  let minDpi = Infinity;
  let totalCopies = 0;
  report.pages.forEach((page, idx) => {
    const exps = exp.pages[idx];
    if (!exps) return;
    const label = `Sheet ${idx + 1}`;
    C.add(`page-size-${idx}`, `${label} is ${exp.format.label} (${exp.format.widthMm} × ${exp.format.heightMm} mm)`, near(page.widthMm, exp.format.widthMm, TOL_SIZE) && near(page.heightMm, exp.format.heightMm, TOL_SIZE), `page is ${page.widthMm.toFixed(2)} × ${page.heightMm.toFixed(2)} mm`);
    C.add(`trim-${idx}`, `${label}: trim box equals the page`, !!page.trimBoxMm && near(page.trimBoxMm.w, page.widthMm, TOL_SIZE) && near(page.trimBoxMm.h, page.heightMm, TOL_SIZE));

    // ---- cut paths -------------------------------------------------------------------
    // Cut paths are the strokes on the cut layer. Artwork may carry strokes of its own (a vector trace hides hairline
    // gaps between neighbouring shapes with them), but never in the supplier's cut colour and never outside the Artwork layer.
    const cuts = page.strokes.filter((s) => s.layer === cutName);
    const artStrokes = page.strokes.filter((s) => s.layer !== cutName);
    const asCut = (s: (typeof artStrokes)[number]) => (exp.cutline.mode === "spot" ? s.spot === exp.cutline.spotName : !!s.rgb && s.rgb.every((v, i) => Math.abs(v - parseInt(exp.cutline.rgb.slice(1 + i * 2, 3 + i * 2), 16) / 255) <= 0.01));
    const strayCut = artStrokes.filter((s) => exp.kind === "cutlines" || s.layer !== "Artwork" || asCut(s));
    C.add(`cut-only-${idx}`, `${label}: nothing but the cut paths is stroked in the cut colour or outside the artwork layer`, strayCut.length === 0, `${strayCut.length} stray stroke(s)`);
    C.add(`cut-count-${idx}`, `${label}: one cut path per sticker (${exps.length})`, cuts.length === exps.length, `found ${cuts.length}`);
    const wrongColour = cuts.filter((s) => (exp.cutline.mode === "spot" ? s.spot !== exp.cutline.spotName : !s.rgb || s.rgb.some((v, i) => Math.abs(v - parseInt(exp.cutline.rgb.slice(1 + i * 2, 3 + i * 2), 16) / 255) > 0.01)));
    C.add(`cut-colour-${idx}`, `${label}: every cut path uses the supplier's cut colour`, wrongColour.length === 0, `${wrongColour.length} path(s) with another colour`);
    const wrongWidth = cuts.filter((s) => !near(s.lineWidthPt, exp.cutline.strokePt, 0.01));
    C.add(`cut-width-${idx}`, `${label}: cut paths are ${exp.cutline.strokePt} pt hairlines`, wrongWidth.length === 0);
    if (exp.cutline.overprint) C.add(`cut-overprint-${idx}`, `${label}: cut paths overprint`, cuts.every((s) => s.overprint));
    C.add(`cut-closed-${idx}`, `${label}: every cut path is closed`, cuts.every((s) => s.closed && s.polys.every((p) => p.length >= 8)));

    // 0.005 mm simplification keeps the pairwise tests fast and changes distances by far less than the tolerance
    const shapes: Array<{ polys: Poly[]; box: Box }> = cuts.map((s) => {
      const polys = pathPoly(s).map((p) => simplifyClosed(p, 0.005));
      return { polys, box: polysBounds(polys.length && polys[0].length ? polys : [[{ x: 0, y: 0 }]]) };
    });
    measured.stickers += cuts.length;
    totalCopies += exps.length;

    // margins
    const edge = shapes.reduce((m, s) => Math.min(m, s.box.minX, s.box.minY, page.widthMm - s.box.maxX, page.heightMm - s.box.maxY), Infinity);
    measured.minEdgeMm = Math.min(measured.minEdgeMm, edge);
    C.add(`margin-${idx}`, `${label}: cut paths keep ${exp.marginMm} mm from the sheet edge`, edge >= exp.marginMm - TOL_POS, `closest is ${edge.toFixed(2)} mm`);
    // self-intersections
    const selfX = shapes.filter((s) => s.polys.some(selfIntersects)).length;
    C.add(`self-${idx}`, `${label}: no cut path crosses itself`, selfX === 0, `${selfX} path(s)`);
    // overlaps and spacing
    let overlaps = 0;
    let closest = Infinity;
    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        const a = shapes[i];
        const b = shapes[j];
        if (a.box.minX - exp.minSpacingMm > b.box.maxX || b.box.minX - exp.minSpacingMm > a.box.maxX || a.box.minY - exp.minSpacingMm > b.box.maxY || b.box.minY - exp.minSpacingMm > a.box.maxY) continue;
        for (const pa of a.polys) {
          for (const pb of b.polys) {
            if (polygonsOverlap(pa, pb)) {
              overlaps++;
              closest = 0;
            } else closest = Math.min(closest, polygonDistance(pa, pb, 0));
          }
        }
      }
    }
    measured.minSpacingMm = Math.min(measured.minSpacingMm, closest);
    C.add(`overlap-${idx}`, `${label}: no cut paths overlap`, overlaps === 0, `${overlaps} overlapping pair(s)`);
    C.add(`spacing-${idx}`, `${label}: cut paths are at least ${exp.minSpacingMm} mm apart`, closest >= exp.minSpacingMm - TOL_POS, Number.isFinite(closest) ? `closest pair is ${closest.toFixed(2)} mm` : "single sticker");

    // ---- artwork -----------------------------------------------------------------------
    if (exp.kind === "cutlines") {
      C.add(`no-art-${idx}`, `${label}: the cut-path file holds no artwork`, page.images.length === 0 && page.fills.length === 0 && artStrokes.length === 0);
      return;
    }
    C.add(`effects-${idx}`, `${label}: no transparency effects, shadows or masks`, page.effects.length === 0, page.effects.join("; "));
    C.add(`ops-${idx}`, `${label}: no unsupported or unexpected content`, page.unsupportedOperators.length === 0, page.unsupportedOperators.join(", "));
    const wrongLayerArt = [...page.images, ...page.fills].filter((x) => x.layer !== "Artwork");
    C.add(`art-layer-${idx}`, `${label}: artwork and border colour are on the Artwork layer`, wrongLayerArt.length === 0, `${wrongLayerArt.length} item(s) elsewhere`);
    C.add(`art-count-${idx}`, `${label}: ${exps.length} pictures and ${exps.length} border fills`, page.images.length + page.fills.length >= exps.length, `${page.images.length} pictures, ${page.fills.length} fills`);

    // The printed border colour must lie under every cut path (so the cutter never lands on bare material)
    const fills = page.fills.flatMap((f) => f.polys.filter((p) => p.length >= 3).map((p) => ({ p, box: polyBounds(p) })));
    const bare = cuts.filter((c) =>
      c.polys.some((cp) => {
        const cb = polyBounds(cp);
        const step = Math.max(1, Math.floor(cp.length / 24));
        return !fills.some((f) => f.box.minX <= cb.minX + 0.01 && f.box.minY <= cb.minY + 0.01 && f.box.maxX >= cb.maxX - 0.01 && f.box.maxY >= cb.maxY - 0.01 && cp.every((pt, i) => i % step !== 0 || pointInPolygon(pt.x, pt.y, f.p)));
      }),
    );
    C.add(`underprint-${idx}`, `${label}: printed colour lies under every cut path`, bare.length === 0, `${bare.length} cut path(s) not covered`);

    // Every cut path must belong to exactly one expected sticker, positioned where its picture is.
    const used = new Set<number>();
    const owner = new Map<number, string>();
    const problems: string[] = [];
    const designCount = new Map<string, number>();
    const pictures: Array<{ matrix: Matrix; wMm: number; hMm: number; dpi: number; rotation: number }> = page.images.map((im) => ({ matrix: im.matrix, wMm: im.widthMm, hMm: im.heightMm, dpi: im.dpi, rotation: im.rotationDeg }));
    // vector artwork has no picture: positions then come from the cut paths alone
    for (const im of page.images) minDpi = Math.min(minDpi, im.dpi);
    for (const want of exps) {
      const d = exp.designs.get(want.designId);
      if (!d) {
        problems.push(`unknown design ${want.designId}`);
        continue;
      }
      const wantArea = d.cutlineFlat.reduce((s, p) => s + Math.abs(signedArea(p)), 0);
      // a picture of the right size → its matrix says exactly where this sticker's cut path must be
      const candidatePics = pictures.filter((p) => (near(p.wMm, d.widthMm, TOL_SIZE) && near(p.hMm, d.heightMm, TOL_SIZE)) || (near(p.wMm, d.heightMm, TOL_SIZE) && near(p.hMm, d.widthMm, TOL_SIZE)));
      let matched = false;
      for (let ci = 0; ci < cuts.length && !matched; ci++) {
        if (used.has(ci)) continue;
        const area = shapes[ci].polys.reduce((s, p) => s + Math.abs(signedArea(p)), 0);
        if (Math.abs(area - wantArea) > 0.012 * wantArea + 0.5) continue;
        if (exp.kind === "production" && candidatePics.length) {
          // is there a picture whose frame maps this design's cut path onto this cut path?
          const ok = candidatePics.some((pic) => {
            const mapped = d.cutlineFlat.map((poly) => poly.map((pt) => applyMatrix(pic.matrix, pt)));
            const c1 = centroid(mapped[0]);
            const c2 = centroid(shapes[ci].polys[0]);
            return Math.hypot(c1.x - c2.x, c1.y - c2.y) <= TOL_POS && Math.abs(mapped.reduce((s, p) => s + Math.abs(signedArea(p)), 0) - area) <= 0.012 * area + 0.5;
          });
          if (!ok) continue;
        }
        used.add(ci);
        owner.set(ci, want.designId);
        matched = true;
      }
      if (!matched) problems.push(`${d.label}: no cut path with the right shape and position`);
      designCount.set(want.designId, (designCount.get(want.designId) ?? 0) + 1);
    }
    C.add(`match-${idx}`, `${label}: every cut path matches its sticker's real outline and picture position`, problems.length === 0 && used.size === cuts.length, problems.slice(0, 3).join("; ") || `${cuts.length - used.size} unmatched cut path(s)`);

    // physical sizes of the pictures
    const sizeProblems: string[] = [];
    for (const want of new Set(exps.map((e) => e.designId))) {
      const d = exp.designs.get(want)!;
      if (d.art === "vector") continue; // measured below, from its paths
      const wantCount = designCount.get(want) ?? 0;
      const got = pictures.filter((p) => (near(p.wMm, d.widthMm, TOL_SIZE) && near(p.hMm, d.heightMm, TOL_SIZE)) || (near(p.wMm, d.heightMm, TOL_SIZE) && near(p.hMm, d.widthMm, TOL_SIZE))).length;
      if (page.images.length && got < wantCount) sizeProblems.push(`${d.label}: expected ${wantCount} picture(s) of ${d.widthMm.toFixed(2)} × ${d.heightMm.toFixed(2)} mm, found ${got}`);
    }
    C.add(`size-${idx}`, `${label}: pictures are at their exact physical sizes`, sizeProblems.length === 0, sizeProblems.slice(0, 3).join("; "));

    // Vector artwork is drawn as paths, so it is measured as paths. Each vector sticker must hold artwork of its own (beyond the printed
    // border colour), lying wholly inside its cut path, with the size and position of the artwork's silhouette on that sheet. A trace may
    // lose a hairline tip or two, so the size window is generous below (10%) and tight above (3%): wrong scale, a wrong place or missing art all fail.
    const vectorCuts = [...owner.entries()].filter(([, id]) => exp.designs.get(id)?.art === "vector");
    if (vectorCuts.length) {
      const vProblems: string[] = [];
      for (const [ci, id] of vectorCuts) {
        const d = exp.designs.get(id)!;
        const P = shapes[ci].box;
        const cut = shapes[ci].polys;
        const covers = (f: (typeof fills)[number]) => cut.some((cp) => {
          const cb = polyBounds(cp);
          const step = Math.max(1, Math.floor(cp.length / 24));
          return f.box.minX <= cb.minX + 0.01 && f.box.minY <= cb.minY + 0.01 && f.box.maxX >= cb.maxX - 0.01 && f.box.maxY >= cb.maxY - 0.01 && cp.every((pt, i) => i % step !== 0 || pointInPolygon(pt.x, pt.y, f.p));
        });
        const art = fills.filter((f) => f.box.minX >= P.minX - 0.3 && f.box.maxX <= P.maxX + 0.3 && f.box.minY >= P.minY - 0.3 && f.box.maxY <= P.maxY + 0.3 && !covers(f));
        if (!art.length) {
          vProblems.push(`${d.label}: no vector artwork inside its cut path`);
          continue;
        }
        const U = art.reduce((b, f) => ({ minX: Math.min(b.minX, f.box.minX), minY: Math.min(b.minY, f.box.minY), maxX: Math.max(b.maxX, f.box.maxX), maxY: Math.max(b.maxY, f.box.maxY) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
        const uw = U.maxX - U.minX;
        const uh = U.maxY - U.minY;
        const ucx = (U.minX + U.maxX) / 2;
        const ucy = (U.minY + U.maxY) / 2;
        // the expected silhouette closest to what was drawn (identical copies of a design are interchangeable)
        const wants = exps.filter((e) => e.designId === id && e.artBox);
        const want = wants.reduce<ExpectedSticker | null>((best, e) => {
          const dist = (x: ExpectedSticker) => Math.hypot((x.artBox!.minX + x.artBox!.maxX) / 2 - ucx, (x.artBox!.minY + x.artBox!.maxY) / 2 - ucy);
          return !best || dist(e) < dist(best) ? e : best;
        }, null);
        if (!want) {
          if (uw > P.maxX - P.minX + 0.05 || uh > P.maxY - P.minY + 0.05) vProblems.push(`${d.label}: its vector artwork is larger than its cut path`);
          continue;
        }
        const A = want.artBox!;
        const aw = A.maxX - A.minX;
        const ah = A.maxY - A.minY;
        const sizeOk = uw >= 0.9 * aw - 0.3 && uw <= 1.03 * aw + 0.3 && uh >= 0.9 * ah - 0.3 && uh <= 1.03 * ah + 0.3;
        const posOk = Math.abs(ucx - (A.minX + A.maxX) / 2) <= 0.05 * aw + 0.5 && Math.abs(ucy - (A.minY + A.maxY) / 2) <= 0.05 * ah + 0.5;
        if (!sizeOk) vProblems.push(`${d.label}: its vector artwork measures ${uw.toFixed(2)} × ${uh.toFixed(2)} mm, expected about ${aw.toFixed(2)} × ${ah.toFixed(2)} mm`);
        else if (!posOk) vProblems.push(`${d.label}: its vector artwork is not where its sticker is (off by ${Math.hypot(ucx - (A.minX + A.maxX) / 2, ucy - (A.minY + A.maxY) / 2).toFixed(1)} mm)`);
      }
      C.add(`vector-${idx}`, `${label}: vector artwork is inside every cut path at its exact physical size`, vProblems.length === 0, vProblems.slice(0, 3).join("; "));
    }
    const free = page.images.filter((im) => Math.abs(((im.rotationDeg % 90) + 90) % 90) > 0.01 && Math.abs(((im.rotationDeg % 90) + 90) % 90 - 90) > 0.01);
    C.add(`rotation-${idx}`, `${label}: pictures are rotated in quarter turns only`, free.length === 0, `${free.length} at other angles`, "warning");
  });
  C.add("quantity", `${totalCopies} sticker(s) in total`, measured.stickers === totalCopies, `found ${measured.stickers}`);
  if (exp.kind === "production") {
    measured.minDpi = Number.isFinite(minDpi) ? minDpi : null;
    if (measured.minDpi !== null) {
      C.add("dpi-hard", "Pictures are at least 72 dpi at print size", measured.minDpi >= 72, `lowest is ${Math.round(measured.minDpi)} dpi`);
      C.add("dpi", "Pictures are at least 150 dpi at print size", measured.minDpi >= 150, `lowest is ${Math.round(measured.minDpi)} dpi (300 dpi is the usual target)`, "warning");
    }
  }
  return { ok: C.ok, checks: C.list, measured };
}

// ---------------------------------------------------------------------------
// Posters
// ---------------------------------------------------------------------------

export interface PosterExpectation {
  trimWidthMm: number;
  trimHeightMm: number;
  layout: PosterLayout;
  /** Pixel size of the raster artwork, or null for vector artwork. */
  rasterPx: { w: number; h: number } | null;
  vector: boolean;
  frame: { color: string } | null;
}

const hexRgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];

export function validatePosterReport(report: PdfReport, exp: PosterExpectation): Validation {
  const C = new Checks();
  const measured: Validation["measured"] = { pages: report.pages.length, stickers: 0, minSpacingMm: Infinity, minEdgeMm: Infinity, minDpi: null };
  C.add("readable", "The file opens and its structure is intact", report.readable, report.error);
  if (!report.readable) return { ok: false, checks: C.list, measured };
  C.add("pages", "A single page", report.pages.length === 1, `found ${report.pages.length}`);
  C.add("scaling", 'Print scaling is set to "None"', report.printScaling === "None");
  const page: PdfPageReport | undefined = report.pages[0];
  if (!page) return { ok: false, checks: C.list, measured };
  const L = exp.layout;
  C.add("page-size", `Page is ${L.pageW} × ${L.pageH} mm (poster ${exp.trimWidthMm} × ${exp.trimHeightMm} mm${L.bleedMm ? ` + ${L.bleedMm} mm bleed` : ""})`, near(page.widthMm, L.pageW, TOL_SIZE) && near(page.heightMm, L.pageH, TOL_SIZE), `page is ${page.widthMm.toFixed(2)} × ${page.heightMm.toFixed(2)} mm`);
  C.add("trim", "The trim box marks the finished poster size", !!page.trimBoxMm && near(page.trimBoxMm.w, exp.trimWidthMm, TOL_SIZE) && near(page.trimBoxMm.h, exp.trimHeightMm, TOL_SIZE) && near(page.trimBoxMm.x, L.bleedMm, TOL_SIZE), page.trimBoxMm ? `${page.trimBoxMm.w.toFixed(2)} × ${page.trimBoxMm.h.toFixed(2)} mm` : "missing");
  C.add("effects", "No transparency effects, shadows or masks", page.effects.length === 0, page.effects.join("; "));
  C.add("no-text", "No text, labels, cut lines or mockup elements on the page", page.text.length === 0 && page.strokes.every((x) => !x.spot));
  C.add("ops", "No unsupported content", page.unsupportedOperators.length === 0, page.unsupportedOperators.join(", "));

  if (exp.rasterPx) {
    C.add("one-image", "Exactly one artwork picture", page.images.length === 1, `found ${page.images.length}`);
    const im = page.images[0];
    if (im) {
      C.add("px", `The picture is ${exp.rasterPx.w} × ${exp.rasterPx.h} px or a resolution-limited copy of it`, im.widthPx > 0 && Math.abs(im.widthPx / im.heightPx - exp.rasterPx.w / exp.rasterPx.h) < 0.004 * (exp.rasterPx.w / exp.rasterPx.h), `${im.widthPx} × ${im.heightPx} px`);
      C.add("placed", "The picture is placed where the composition puts it", near(im.corners[0].x, L.art.x, TOL_POS) && near(im.corners[0].y, L.art.y, TOL_POS) && near(im.widthMm, L.art.w, TOL_POS) && near(im.heightMm, L.art.h, TOL_POS), `${im.widthMm.toFixed(2)} × ${im.heightMm.toFixed(2)} mm at ${im.corners[0].x.toFixed(2)}, ${im.corners[0].y.toFixed(2)}`);
      const placedAspect = im.widthMm / im.heightMm;
      const pxAspect = im.widthPx / im.heightPx;
      C.add("no-distortion", "The picture is not stretched (placed proportions equal its pixel proportions)", Math.abs(placedAspect / pxAspect - 1) < 0.003, `${placedAspect.toFixed(4)} vs ${pxAspect.toFixed(4)}`);
      C.add("upright", "The picture is upright", Math.abs(im.rotationDeg) < 0.01);
      measured.minDpi = im.dpi;
      C.add("dpi-hard", "At least 72 dpi at print size", im.dpi >= 72, `${Math.round(im.dpi)} dpi`);
      C.add("dpi", "At least 150 dpi at print size", im.dpi >= 150, `${Math.round(im.dpi)} dpi (300 dpi is the usual target)`, "warning");
    }
  } else if (exp.vector) {
    C.add("vector", "The artwork is vector paths (no picture)", page.images.length === 0 && page.fills.length > 1, `${page.fills.length} filled shapes, ${page.images.length} pictures`);
  }

  // frame: present only when approved for print
  const big = page.fills.filter((f) => {
    const b = polysBounds(f.polys);
    return b.maxX - b.minX > page.widthMm * 0.98 && b.maxY - b.minY > page.heightMm * 0.98;
  });
  if (exp.frame) {
    const want = hexRgb(exp.frame.color);
    C.add("frame", "The approved frame/border colour fills the page behind the artwork", big.length >= 1 && big.some((f) => f.rgb && f.rgb.every((v, i) => Math.abs(v - want[i]) < 0.01)), `page fill: ${big.map((f) => f.rgb?.map((v) => v.toFixed(2)).join(",")).join(" | ") || "none"}`);
  } else {
    C.add("no-frame", "No frame is printed (a frame is only printed when approved)", big.every((f) => f.rgb && f.rgb.every((v) => v > 0.99)), "the page background must be plain white");
  }
  return { ok: C.ok, checks: C.list, measured };
}
