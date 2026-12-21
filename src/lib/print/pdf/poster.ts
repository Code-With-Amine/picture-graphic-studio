/**
 * The production poster file: one page per poster size, at the exact trim size plus bleed, with the
 * artwork as a high-resolution picture or as vector paths — and the frame only when it was approved
 * for print. No wall, no mockup frame, no shadow, ever.
 */
import { downscaleRgba } from "../image";
import { computePosterLayout, type PosterLayout } from "../poster";
import type { PosterConfig, Raster } from "../types";
import { mmToPt, PT_PER_MM } from "../units";
import { sheetToPdf } from "./sheet";
import { svgInnerToPdf } from "./svgpath";
import { ascii, hexToRgb, num, pdfDate, pdfText, PdfBuilder, SRGB_COLORSPACE } from "./writer";

export type PosterArt =
  | { mode: "raster"; raster: Raster }
  | { mode: "jpeg"; bytes: Uint8Array; width: number; height: number; components: 1 | 3 }
  | { mode: "vector"; inner: string; width: number; height: number };

export interface PosterFileInput {
  title: string;
  trimWidthMm: number;
  trimHeightMm: number;
  art: PosterArt;
  config: PosterConfig;
  maxDpi: number;
  createdAt: string;
}

export interface PosterFileResult {
  bytes: Uint8Array;
  layout: PosterLayout;
  dpi: number | null;
  warnings: string[];
}

const artSize = (a: PosterArt) => (a.mode === "raster" ? { w: a.raster.width, h: a.raster.height } : a.mode === "jpeg" ? { w: a.width, h: a.height } : { w: a.width, h: a.height });

export async function buildPosterPdf(input: PosterFileInput): Promise<PosterFileResult> {
  const { w: aw, h: ah } = artSize(input.art);
  const layout = computePosterLayout(aw / ah, input.trimWidthMm, input.trimHeightMm, input.config);
  const warnings = [...layout.warnings];
  const pdf = new PdfBuilder();
  const catalog = pdf.reserve();
  const pagesRoot = pdf.reserve();
  const info = pdf.reserve();
  const srgb = pdf.add(SRGB_COLORSPACE);

  let dpi: number | null = null;
  let xobject = "";
  let draw = "";
  const toPdf = sheetToPdf(layout.pageH);
  const place = (r: { x: number; y: number; w: number; h: number }) => [PT_PER_MM * r.w, 0, 0, PT_PER_MM * r.h, PT_PER_MM * r.x, PT_PER_MM * (layout.pageH - r.y - r.h)].map((v) => num(v, 5)).join(" ");

  if (input.art.mode === "vector") {
    const v = svgInnerToPdf(input.art.inner);
    if (v.unsupported.length) warnings.push(`The vector artwork uses ${v.unsupported.join(", ")}, which was ignored.`);
    const sx = layout.art.w / input.art.width;
    const sy = layout.art.h / input.art.height;
    // artwork y-down mm → PDF points
    const m = [sx * PT_PER_MM, 0, 0, -sy * PT_PER_MM, layout.art.x * PT_PER_MM, (layout.pageH - layout.art.y) * PT_PER_MM];
    draw = `q\n${m.map((x) => num(x, 6)).join(" ")} cm\n${v.ops}Q\n`;
  } else {
    let ref: number;
    if (input.art.mode === "jpeg") {
      dpi = input.art.width / (layout.art.w / 25.4);
      ref = await pdf.addStream(
        `/Type /XObject /Subtype /Image /Width ${input.art.width} /Height ${input.art.height} /ColorSpace ${input.art.components === 1 ? "/DeviceGray" : `${srgb} 0 R`} /BitsPerComponent 8 /Filter /DCTDecode`,
        input.art.bytes,
        false,
      );
    } else {
      const wanted = Math.ceil((layout.art.w / 25.4) * input.maxDpi);
      const raster = downscaleRgba(input.art.raster, wanted);
      dpi = raster.width / (layout.art.w / 25.4);
      const n = raster.width * raster.height;
      const rgb = new Uint8Array(n * 3);
      const alpha = new Uint8Array(n);
      let hasAlpha = false;
      for (let i = 0; i < n; i++) {
        rgb[i * 3] = raster.data[i * 4];
        rgb[i * 3 + 1] = raster.data[i * 4 + 1];
        rgb[i * 3 + 2] = raster.data[i * 4 + 2];
        alpha[i] = raster.data[i * 4 + 3];
        if (alpha[i] !== 255) hasAlpha = true;
      }
      let sm = "";
      if (hasAlpha) sm = ` /SMask ${await pdf.addStream(`/Type /XObject /Subtype /Image /Width ${raster.width} /Height ${raster.height} /ColorSpace /DeviceGray /BitsPerComponent 8`, alpha)} 0 R`;
      ref = await pdf.addStream(`/Type /XObject /Subtype /Image /Width ${raster.width} /Height ${raster.height} /ColorSpace ${srgb} 0 R /BitsPerComponent 8${sm}`, rgb);
    }
    if (dpi < 150) warnings.push(`The artwork is only ${Math.round(dpi)} dpi at this print size — it may look soft. 150 dpi is the minimum, 300 dpi is the target.`);
    xobject = `/ImArt ${ref} 0 R`;
    draw = `q\n${place(layout.art)} cm\n/ImArt Do\nQ\n`;
  }

  // page content: background / frame colour over the whole page, then the artwork (clipped when it overflows)
  const [br, bg, bb] = hexToRgb(layout.background);
  let c = `/CS_sRGB cs ${num(br, 4)} ${num(bg, 4)} ${num(bb, 4)} sc\n0 0 ${num(mmToPt(layout.pageW), 3)} ${num(mmToPt(layout.pageH), 3)} re f\n`;
  if (layout.clip) c += `q\n${num(layout.clip.x * PT_PER_MM, 3)} ${num((layout.pageH - layout.clip.y - layout.clip.h) * PT_PER_MM, 3)} ${num(layout.clip.w * PT_PER_MM, 3)} ${num(layout.clip.h * PT_PER_MM, 3)} re W n\n${draw}Q\n`;
  else c += draw;
  void toPdf;

  const content = await pdf.addStream("", ascii(c));
  const W = num(mmToPt(layout.pageW), 3);
  const H = num(mmToPt(layout.pageH), 3);
  const tb = `[${num(layout.trim.x * PT_PER_MM, 3)} ${num(layout.trim.y * PT_PER_MM, 3)} ${num((layout.trim.x + layout.trim.w) * PT_PER_MM, 3)} ${num((layout.trim.y + layout.trim.h) * PT_PER_MM, 3)}]`;
  const page = pdf.add(
    `<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 ${W} ${H}] /TrimBox ${tb} /BleedBox [0 0 ${W} ${H}] /Rotate 0 ` +
      `/Resources << /XObject << ${xobject} >> /ColorSpace << /CS_sRGB ${srgb} 0 R >> >> /Contents ${content} 0 R >>`,
  );
  pdf.set(pagesRoot, `<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`);
  pdf.set(catalog, `<< /Type /Catalog /Pages ${pagesRoot} 0 R /ViewerPreferences << /PrintScaling /None >> >>`);
  pdf.set(info, `<< /Title ${pdfText(input.title)} /Producer (StreamSphere Print Studio) /CreationDate (${pdfDate(input.createdAt)}) >>`);
  return { bytes: await pdf.build(catalog, info), layout, dpi, warnings };
}
