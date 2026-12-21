/**
 * The production sticker sheet. One PDF per sheet format holds every sheet of that format as a page;
 * the page IS the paper (A4 or A3 at 1:1, "do not scale when printing" set). Layers:
 *
 *   Artwork     the printed border colour and the artwork, at true physical size, no effects
 *   <cutline>   the cut path of every sticker, in the supplier's convention (a spot colour on its own layer)
 *   Job info    a small slug in the margin that is visible on screen but does not print
 *
 * Nothing here knows about mockups: no shadows, no highlights, no backgrounds.
 */
import { downscaleRgba } from "../image";
import { chain, transformLoop, type Matrix, type Poly } from "../polygon";
import type { PlannedSheet } from "../plan";
import type { StickerOutlines } from "../sticker";
import type { PrintSettings, Raster, SheetFormat } from "../types";
import { dpiOf, mmToPt, PT_PER_MM } from "../units";
import { svgInnerToPdf } from "./svgpath";
import { ascii, hexToRgb, num, pdfDate, pdfName, pdfText, PdfBuilder, SRGB_COLORSPACE } from "./writer";

export interface StickerPrintDesign {
  id: string;
  label: string;
  /** Size of the artwork picture on the sheet, mm. */
  widthMm: number;
  heightMm: number;
  outlines: Pick<StickerOutlines, "bleed" | "cutline" | "cutlineFlat">;
  /** Printed border colour (fills out to the bleed edge). */
  borderColor: string;
  art: { mode: "raster"; raster: Raster } | { mode: "vector"; inner: string; width: number; height: number };
}

export interface SheetFileInput {
  reference: string;
  format: SheetFormat;
  sheets: PlannedSheet[];
  designs: Map<string, StickerPrintDesign>;
  settings: PrintSettings;
  /** ISO timestamp stored in the file (pass a fixed value to get byte-identical files). */
  createdAt: string;
  kind: "production" | "cutlines";
}

export interface SheetFileResult {
  bytes: Uint8Array;
  pages: number;
  copies: number;
  warnings: string[];
}

/** Sheet millimetres (y down, origin top-left) → PDF points (y up, origin bottom-left). */
export const sheetToPdf = (heightMm: number): Matrix => [PT_PER_MM, 0, 0, -PT_PER_MM, 0, heightMm * PT_PER_MM];

const m6 = (m: Matrix) => m.map((v) => num(v, 5)).join(" ");

function polyOps(polys: Poly[]): string {
  let s = "";
  for (const p of polys) {
    if (p.length < 3) continue;
    s += `${num(p[0].x, 3)} ${num(p[0].y, 3)} m\n`;
    for (let i = 1; i < p.length; i++) s += `${num(p[i].x, 3)} ${num(p[i].y, 3)} l\n`;
    s += "h\n";
  }
  return s;
}

function loopOps(loops: ReturnType<typeof transformLoop>[]): string {
  let s = "";
  for (const l of loops) {
    s += `${num(l.start.x, 3)} ${num(l.start.y, 3)} m\n`;
    for (const [c1, c2, e] of l.segs) s += `${num(c1.x, 3)} ${num(c1.y, 3)} ${num(c2.x, 3)} ${num(c2.y, 3)} ${num(e.x, 3)} ${num(e.y, 3)} c\n`;
    s += "h\n";
  }
  return s;
}

async function imageObjects(pdf: PdfBuilder, raster: Raster, hasAlpha: boolean, colorSpaceRef: number): Promise<number> {
  const n = raster.width * raster.height;
  const rgb = new Uint8Array(n * 3);
  const alpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = raster.data[i * 4];
    rgb[i * 3 + 1] = raster.data[i * 4 + 1];
    rgb[i * 3 + 2] = raster.data[i * 4 + 2];
    alpha[i] = raster.data[i * 4 + 3];
  }
  let smask = "";
  if (hasAlpha) {
    const sm = await pdf.addStream(`/Type /XObject /Subtype /Image /Width ${raster.width} /Height ${raster.height} /ColorSpace /DeviceGray /BitsPerComponent 8`, alpha);
    smask = ` /SMask ${sm} 0 R`;
  }
  return pdf.addStream(`/Type /XObject /Subtype /Image /Width ${raster.width} /Height ${raster.height} /ColorSpace ${colorSpaceRef} 0 R /BitsPerComponent 8${smask}`, rgb);
}

export async function buildSheetPdf(input: SheetFileInput): Promise<SheetFileResult> {
  const { format, settings } = input;
  const warnings: string[] = [];
  const pdf = new PdfBuilder();
  const catalog = pdf.reserve();
  const pagesRoot = pdf.reserve();
  const info = pdf.reserve();

  // --- shared resources -------------------------------------------------------------------
  const cs = settings.cutline;
  const srgb = pdf.add(SRGB_COLORSPACE);
  const cutSpace =
    cs.mode === "spot"
      ? pdf.add(`[/Separation ${pdfName(cs.spotName)} /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [${cs.alt.map((v) => num(v, 4)).join(" ")}] /N 1 >>]`)
      : null;
  const font = pdf.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const gsOverprint = pdf.add("<< /Type /ExtGState /OP true /op true /OPM 1 >>");
  const ocgArt = pdf.add(`<< /Type /OCG /Name (Artwork) /Intent /View /Usage << /Print << /PrintState /ON >> /View << /ViewState /ON >> >> >>`);
  const ocgCut = pdf.add(`<< /Type /OCG /Name ${pdfText(cs.layerName)} /Intent /View /Usage << /Print << /PrintState /ON >> /View << /ViewState /ON >> >> >>`);
  const ocgInfo = pdf.add(`<< /Type /OCG /Name (Job info) /Intent /View /Usage << /Print << /PrintState /OFF >> /View << /ViewState /ON >> >> >>`);

  // --- one image XObject per raster design, reused by every copy -----------------------------
  const images = new Map<string, { ref: number; name: string }>();
  const usedDesigns = new Set(input.sheets.flatMap((s) => s.placements.map((p) => p.designId)));
  if (input.kind === "production") {
    for (const id of usedDesigns) {
      const d = input.designs.get(id);
      if (!d) throw new Error(`Design ${id} is missing from the sheet input.`);
      if (d.art.mode !== "raster") continue;
      const dpi = dpiOf(d.art.raster.width, d.widthMm);
      if (dpi < 150) warnings.push(`${d.label}: ${Math.round(dpi)} dpi at ${d.widthMm.toFixed(1)} mm wide — below 150 dpi, edges may look soft in print.`);
      const wanted = Math.ceil((d.widthMm / 25.4) * settings.maxDpi);
      const raster = downscaleRgba(d.art.raster, wanted);
      let hasAlpha = false;
      for (let i = 3; i < raster.data.length; i += 4) if (raster.data[i] !== 255) {
        hasAlpha = true;
        break;
      }
      const ref = await imageObjects(pdf, raster, hasAlpha, srgb);
      images.set(id, { ref, name: `Im${images.size + 1}` });
    }
  }
  // --- pages ---------------------------------------------------------------------------
  const pageRefs: number[] = [];
  const toPdf = sheetToPdf(format.heightMm);
  let copies = 0;
  const total = input.sheets.length;
  for (const sheet of input.sheets) {
    let c = "";
    if (input.kind === "production") {
      c += "/OC /OCArt BDC\n";
      for (const p of sheet.placements) {
        const d = input.designs.get(p.designId)!;
        const local = chain(p.matrix, toPdf);
        const [r, g, b] = hexToRgb(d.borderColor);
        // border colour out to the bleed edge, then the artwork clipped to that same edge so nothing
        // (a speck, a soft shadow in the file) can print beyond what will be cut
        c += `q\n${m6(local)} cm\n/CS_sRGB cs ${num(r, 4)} ${num(g, 4)} ${num(b, 4)} sc\n${polyOps(d.outlines.bleed)}f\n${polyOps(d.outlines.bleed)}W n\n`;
        if (d.art.mode === "raster") {
          const im = images.get(d.id)!;
          c += `q\n${m6([d.widthMm, 0, 0, -d.heightMm, 0, d.heightMm])} cm\n/${im.name} Do\nQ\n`;
        } else {
          const v = svgInnerToPdf(d.art.inner);
          if (v.unsupported.length) warnings.push(`${d.label}: the vector artwork uses ${v.unsupported.join(", ")}, which was ignored.`);
          c += `q\n${m6([d.widthMm / d.art.width, 0, 0, d.heightMm / d.art.height, 0, 0])} cm\n${v.ops}Q\n`;
        }
        c += "Q\n";
        copies++;
      }
      c += "EMC\n";
    } else {
      copies += sheet.placements.length;
    }

    c += "/OC /OCCut BDC\nq\n";
    c += cs.mode === "spot" ? "/CS_Cut CS 1 SCN\n" : (() => { const [r, g, b] = hexToRgb(cs.rgb); return `/CS_sRGB CS ${num(r, 4)} ${num(g, 4)} ${num(b, 4)} SC\n`; })();
    c += `${num(cs.strokePt, 3)} w 1 j 1 J\n`;
    if (cs.overprint) c += "/GS_OP gs\n";
    for (const p of sheet.placements) {
      const d = input.designs.get(p.designId)!;
      const m = chain(p.matrix, toPdf);
      c += loopOps(d.outlines.cutline.map((l) => transformLoop(l, m)));
      c += "S\n";
    }
    c += "Q\nEMC\n";

    if (settings.slug) {
      const text = `${input.reference} | ${format.label} sheet ${sheet.number} of ${total} | ${sheet.placements.length} stickers | ${input.createdAt.slice(0, 10)}`;
      c += `/OC /OCInfo BDC\nBT\n/F1 6 Tf\n0 g\n${num(mmToPt(settings.marginMm), 3)} ${num(mmToPt(4), 3)} Td\n${pdfText(text.replace(/[^\x20-\x7e]/g, "?"))} Tj\nET\nEMC\n`;
    }

    const content = await pdf.addStream("", ascii(c));
    const xobj = [...images.values()].map((i) => `/${i.name} ${i.ref} 0 R`).join(" ");
    const W = num(mmToPt(format.widthMm), 3);
    const H = num(mmToPt(format.heightMm), 3);
    const page = pdf.add(
      `<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 ${W} ${H}] /TrimBox [0 0 ${W} ${H}] /BleedBox [0 0 ${W} ${H}] /Rotate 0 ` +
        `/Resources << /XObject << ${xobj} >> /ColorSpace << /CS_sRGB ${srgb} 0 R${cutSpace ? ` /CS_Cut ${cutSpace} 0 R` : ""} >> /Font << /F1 ${font} 0 R >> /ExtGState << /GS_OP ${gsOverprint} 0 R >> ` +
        `/Properties << /OCArt ${ocgArt} 0 R /OCCut ${ocgCut} 0 R /OCInfo ${ocgInfo} 0 R >> >> /Contents ${content} 0 R >>`,
    );
    pageRefs.push(page);
  }
  pdf.set(pagesRoot, `<< /Type /Pages /Kids [${pageRefs.map((r) => `${r} 0 R`).join(" ")}] /Count ${pageRefs.length} >>`);
  pdf.set(
    catalog,
    `<< /Type /Catalog /Pages ${pagesRoot} 0 R /ViewerPreferences << /PrintScaling /None /PickTrayByPDFSize true >> ` +
      `/OCProperties << /OCGs [${ocgArt} 0 R ${ocgCut} 0 R ${ocgInfo} 0 R] /D << /Order [${ocgArt} 0 R ${ocgCut} 0 R ${ocgInfo} 0 R] /ON [${ocgArt} 0 R ${ocgCut} 0 R ${ocgInfo} 0 R] ` +
      `/AS [<< /Event /Print /OCGs [${ocgInfo} 0 R] /Category [/Print] >>] >> >> >>`,
  );
  const title = `${input.reference} ${input.kind === "cutlines" ? "cut paths" : "stickers"} ${format.label}`;
  pdf.set(info, `<< /Title ${pdfText(title)} /Producer (StreamSphere Print Studio) /CreationDate (${pdfDate(input.createdAt)}) /Subject ${pdfText(`${copies} stickers on ${total} ${format.label} sheet(s)`)} >>`);
  return { bytes: await pdf.build(catalog, info), pages: pageRefs.length, copies, warnings };
}
