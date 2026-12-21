/**
 * Plain files the administrator can download or hand to a supplier next to the PDFs. Pure string work.
 */
import type { BezierLoop } from "./polygon";
import type { StickerOutlines } from "./sticker";
import type { CutlineConvention } from "./types";

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

function loopPath(loop: BezierLoop): string {
  let d = `M${f(loop.start.x)} ${f(loop.start.y)}`;
  for (const [c1, c2, e] of loop.segs) d += `C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(e.x)} ${f(e.y)}`;
  return `${d}Z`;
}

/**
 * The production cut path of one sticker, on its own: millimetre units, one path per piece, in a group named
 * after the supplier's layer, stroked in the supplier's colour with no fill. It contains NO artwork.
 */
export function cutlineSvg(outlines: Pick<StickerOutlines, "cutline" | "bounds" | "widthMm" | "heightMm">, convention: CutlineConvention, title = "Sticker cut path"): string {
  const { minX, minY, maxX, maxY } = outlines.bounds;
  const w = maxX - minX;
  const h = maxY - minY;
  const name = convention.layerName.replace(/[^A-Za-z0-9 _.-]/g, "");
  const stroke = convention.rgb;
  const paths = outlines.cutline.map((l) => `<path d="${loopPath(l)}"/>`).join("");
  const stroked = convention.strokePt * 0.352778;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(minX)} ${f(minY)} ${f(w)} ${f(h)}" width="${f(w)}mm" height="${f(h)}mm">` +
    `<title>${title.replace(/[<>&]/g, "")}</title>` +
    `<desc>Cut path only. Spot colour or layer: ${name}. Units: millimetres. Artwork box ${f(outlines.widthMm)} × ${f(outlines.heightMm)} mm.</desc>` +
    `<g id="${name.replace(/ /g, "_")}" fill="none" stroke="${stroke}" stroke-width="${f(stroked)}">${paths}</g>` +
    `</svg>\n`
  );
}

/** The traced artwork as a standalone SVG file (what the vectoriser produced, with a viewBox in its own pixels). */
export function vectorSvgFile(inner: string, width: number, height: number): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${inner}</svg>\n`;
}
