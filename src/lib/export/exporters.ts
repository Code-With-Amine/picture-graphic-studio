/**
 * Client-side exporters. All free/open-source, nothing leaves the browser:
 *  - SVG: the framed vector document as-is
 *  - PDF: true vector PDF via jsPDF + svg2pdf.js (loaded on demand)
 *  - PNG: SVG rasterized at 1×–4× (transparency preserved)
 *  - JPEG: SVG rasterized on a solid background with a quality setting
 */
export type ExportFormat = "svg" | "pdf" | "png" | "jpeg";

export interface ExportOptions {
  format: ExportFormat;
  /** PNG/JPEG size multiplier relative to the 1080-based canvas. */
  scale: number;
  /** JPEG quality 0.5–1. */
  quality: number;
  /** Fill used behind transparent areas for JPEG (JPEG has no alpha). */
  jpegBackground: string;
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

function svgDataUrl(svg: string) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

async function rasterize(svg: string, W: number, H: number, scale: number, fill?: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = svgDataUrl(svg);
  await img.decode();
  const canvas = document.createElement("canvas");
  const cw = Math.round(W * scale);
  const ch = Math.round(H * scale);
  if (cw * ch > 64_000_000) throw new Error("That size is too large for the browser — try a smaller scale.");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, cw, ch);
  }
  ctx.drawImage(img, 0, 0, cw, ch);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Export failed."))), type, quality),
  );
}

export async function exportGraphic(svg: string, W: number, H: number, o: ExportOptions): Promise<Blob> {
  switch (o.format) {
    case "svg":
      return new Blob([svg], { type: "image/svg+xml" });

    case "png":
      return canvasToBlob(await rasterize(svg, W, H, o.scale), "image/png");

    case "jpeg":
      return canvasToBlob(await rasterize(svg, W, H, o.scale, o.jpegBackground), "image/jpeg", o.quality);

    case "pdf": {
      const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);
      const doc = new jsPDF({
        unit: "px",
        format: [W, H],
        orientation: W > H ? "landscape" : "portrait",
        hotfixes: ["px_scaling"],
        compress: true,
      });
      // svg2pdf needs a live element to resolve styles; keep it off-screen briefly.
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden";
      host.innerHTML = svg;
      document.body.appendChild(host);
      try {
        const el = host.querySelector("svg");
        if (!el) throw new Error("Invalid SVG.");
        await svg2pdf(el, doc, { x: 0, y: 0, width: W, height: H });
      } finally {
        host.remove();
      }
      return doc.output("blob");
    }
  }
}

export const FORMAT_META: Record<ExportFormat, { label: string; ext: string; blurb: string }> = {
  svg: { label: "SVG", ext: "svg", blurb: "Vector · infinitely scalable" },
  pdf: { label: "PDF", ext: "pdf", blurb: "Vector · print & design apps" },
  png: { label: "PNG", ext: "png", blurb: "Crisp raster · transparency" },
  jpeg: { label: "JPEG", ext: "jpg", blurb: "Small file · quick sharing" },
};
