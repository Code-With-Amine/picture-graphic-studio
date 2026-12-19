/**
 * Client-side exporters. All free/open-source, nothing leaves the browser:
 *  - SVG: the framed vector document (optionally stamped with its real-world size)
 *  - PDF: true vector PDF via jsPDF + svg2pdf.js (loaded on demand), page size = print size
 *  - PNG: SVG rasterised at any size, transparency preserved, resolution (dpi) written to the file
 *  - JPEG: SVG rasterised on a solid background with a quality setting, dpi written to the file
 */
import { setJpegDpi, setPngDpi } from "./metadata";

export type ExportFormat = "svg" | "pdf" | "png" | "jpeg";

export interface ExportOptions {
  format: ExportFormat;
  /** PNG/JPEG size multiplier relative to the canvas size (used when `pixelWidth` is not given). */
  scale: number;
  /** JPEG quality 0.5–1. */
  quality: number;
  /** Fill used behind transparent areas for JPEG (JPEG has no alpha). */
  jpegBackground: string;
  /** Raster width in px. Overrides `scale`; the height follows the canvas proportions. */
  pixelWidth?: number;
  /** Resolution written into PNG / JPEG files. */
  dpi?: number;
  /** Real-world size of the canvas. Stamped into the SVG and used as the PDF page size. */
  physical?: { widthMm: number; heightMm: number };
  /** Title stored in the PDF. */
  title?: string;
}

/** Hard limits that keep a tab from running out of memory (and under every browser's canvas limit). */
export const MAX_EXPORT_PIXELS = 64_000_000;
export const MAX_EXPORT_SIDE = 16_384;

export function rasterSize(W: number, H: number, o: Pick<ExportOptions, "scale" | "pixelWidth">) {
  const k = o.pixelWidth ? o.pixelWidth / W : o.scale;
  return { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)) };
}

export function rasterProblem(width: number, height: number): string | null {
  if (width > MAX_EXPORT_SIDE || height > MAX_EXPORT_SIDE) return `Browsers can't make an image wider or taller than ${MAX_EXPORT_SIDE.toLocaleString("en")} px.`;
  if (width * height > MAX_EXPORT_PIXELS) return `That's ${Math.round((width * height) / 1e6)} megapixels — more than a browser can export (${MAX_EXPORT_PIXELS / 1e6}). Choose a smaller size.`;
  return null;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const mmToPt = (mm: number) => (mm * 72) / 25.4;

/** Rewrites the root element's width/height to millimetres; the viewBox (the drawing) is untouched. */
export function withPhysicalSize(svg: string, widthMm: number, heightMm: number): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  return svg.replace(/^(<svg\b[^>]*?)\swidth="[^"]*"\s+height="[^"]*"/, `$1 width="${r(widthMm)}mm" height="${r(heightMm)}mm"`);
}

async function rasterize(svg: string, width: number, height: number, fill?: string): Promise<HTMLCanvasElement> {
  const problem = rasterProblem(width, height);
  if (problem) throw new Error(problem);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The browser couldn't encode that size. Try a smaller one."))), type, quality),
  );
}

async function withDpi(blob: Blob, fix: (b: Uint8Array) => Uint8Array, type: string): Promise<Blob> {
  return new Blob([fix(new Uint8Array(await blob.arrayBuffer())) as BlobPart], { type });
}

export async function exportGraphic(svg: string, W: number, H: number, o: ExportOptions): Promise<Blob> {
  switch (o.format) {
    case "svg": {
      const doc = o.physical ? withPhysicalSize(svg, o.physical.widthMm, o.physical.heightMm) : svg;
      return new Blob([doc], { type: "image/svg+xml" });
    }

    case "png": {
      const { width, height } = rasterSize(W, H, o);
      const blob = await canvasToBlob(await rasterize(svg, width, height), "image/png");
      return o.dpi ? withDpi(blob, (b) => setPngDpi(b, o.dpi!), "image/png") : blob;
    }

    case "jpeg": {
      const { width, height } = rasterSize(W, H, o);
      const blob = await canvasToBlob(await rasterize(svg, width, height, o.jpegBackground), "image/jpeg", o.quality);
      return o.dpi ? withDpi(blob, (b) => setJpegDpi(b, o.dpi!), "image/jpeg") : blob;
    }

    case "pdf": {
      const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);
      const wPt = o.physical ? mmToPt(o.physical.widthMm) : W * 0.75;
      const hPt = o.physical ? mmToPt(o.physical.heightMm) : H * 0.75;
      const doc = new jsPDF({ unit: "pt", format: [wPt, hPt], orientation: wPt > hPt ? "landscape" : "portrait", compress: true });
      doc.setProperties({ title: o.title ?? "StreamSphere artwork", creator: "StreamSphere Creator Studio" });
      // svg2pdf needs a live element to resolve styles; keep it off-screen briefly.
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden";
      host.innerHTML = svg;
      document.body.appendChild(host);
      try {
        const el = host.querySelector("svg");
        if (!el) throw new Error("Invalid SVG.");
        await svg2pdf(el, doc, { x: 0, y: 0, width: wPt, height: hPt });
      } finally {
        host.remove();
      }
      return doc.output("blob");
    }
  }
}

export const FORMAT_META: Record<ExportFormat, { label: string; ext: string; mime: string; blurb: string; detail: string }> = {
  svg: { label: "SVG", ext: "svg", mime: "image/svg+xml", blurb: "Vector · infinitely scalable", detail: "Editable paths grouped by colour. Opens in Illustrator, Figma, Inkscape and every browser." },
  pdf: { label: "PDF", ext: "pdf", mime: "application/pdf", blurb: "Vector · print & design apps", detail: "True vector page at the print size you choose. The right choice for print shops." },
  png: { label: "PNG", ext: "png", mime: "image/png", blurb: "Crisp raster · transparency", detail: "Pixel-perfect picture with a transparent background. Resolution is saved in the file." },
  jpeg: { label: "JPEG", ext: "jpg", mime: "image/jpeg", blurb: "Small file · quick sharing", detail: "Smallest file for sharing. No transparency — the backdrop colour (or white) fills the canvas." },
};
