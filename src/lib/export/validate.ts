/**
 * Inspects a finished export and reports what is actually in the file — type signature, dimensions,
 * resolution, transparency and (for PDF) whether the page really contains vector paths. Nothing here
 * trusts the code that made the file.
 */
import type { ExportFormat } from "./exporters";
import { isJpeg, isPng, readJpegInfo, readPngInfo } from "./metadata";

export interface Expectation {
  format: ExportFormat;
  /** Raster size in px, or SVG canvas size in px. */
  width?: number;
  height?: number;
  dpi?: number;
  /** The canvas is meant to have transparent areas (PNG/SVG) or must have none (solid backdrop). */
  transparent?: boolean;
  /** Real-world page size for PDF / SVG. */
  physical?: { widthMm: number; heightMm: number };
}

export interface Check {
  label: string;
  ok: boolean;
  detail?: string;
}

export interface Validation {
  ok: boolean;
  checks: Check[];
}

const pass = (label: string, detail?: string): Check => ({ label, ok: true, detail });
const fail = (label: string, detail?: string): Check => ({ label, ok: false, detail });

async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

/** Counts path-painting operators in the page content of a PDF. Returns null if it can't be checked. */
async function pdfVectorOps(bytes: Uint8Array): Promise<{ paths: number; images: number } | null> {
  const latin = new TextDecoder("latin1").decode(bytes);
  const images = (latin.match(/\/Subtype\s*\/Image/g) ?? []).length;
  let paths = 0;
  let checked = 0;
  let from = 0;
  for (;;) {
    const s = latin.indexOf("stream", from);
    if (s < 0) break;
    const e = latin.indexOf("endstream", s + 6);
    if (e < 0) break;
    from = e + 9;
    let a = s + 6;
    if (latin[a] === "\r") a++;
    if (latin[a] === "\n") a++;
    // the end-of-line before "endstream" is not part of the data, and browsers refuse to inflate a stream with junk after it
    let end = e;
    if (latin[end - 1] === "\n") end--;
    if (latin[end - 1] === "\r") end--;
    const raw = bytes.subarray(a, end);
    if (raw.length < 8) continue;
    const text = await inflate(raw);
    if (!text) continue;
    checked++;
    const s2 = new TextDecoder("latin1").decode(text.subarray(0, 4_000_000));
    paths += (s2.match(/\s(?:f\*?|B\*?|S|s|b\*?)\s/g) ?? []).length;
  }
  return checked === 0 ? null : { paths, images };
}

async function alphaStats(blob: Blob): Promise<{ transparent: number; total: number } | null> {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, 256 / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const d = g.getImageData(0, 0, w, h).data;
    let transparent = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) transparent++;
    return { transparent, total: w * h };
  } catch {
    return null;
  }
}

export async function validateExport(blob: Blob, exp: Expectation): Promise<Validation> {
  const checks: Check[] = [];
  if (blob.size === 0) return { ok: false, checks: [fail("File has content", "The file is empty.")] };
  checks.push(pass("File has content", `${(blob.size / 1024).toFixed(blob.size > 1e5 ? 0 : 1)} KB`));
  const bytes = new Uint8Array(await blob.arrayBuffer());

  if (exp.format === "svg") {
    const text = new TextDecoder().decode(bytes);
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const err = doc.querySelector("parsererror");
    checks.push(err ? fail("Valid SVG markup", err.textContent?.slice(0, 120) ?? "Parse error") : pass("Valid SVG markup"));
    const root = doc.documentElement;
    const vb = root.getAttribute("viewBox")?.split(/\s+/).map(Number);
    if (vb && vb.length === 4 && exp.width && exp.height) {
      const same = Math.abs(vb[2] - exp.width) < 0.5 && Math.abs(vb[3] - exp.height) < 0.5;
      checks.push(same ? pass("Canvas size", `${vb[2]} × ${vb[3]} units`) : fail("Canvas size", `viewBox is ${vb[2]} × ${vb[3]}, expected ${exp.width} × ${exp.height}`));
    }
    const paths = doc.querySelectorAll("path").length;
    checks.push(paths > 0 ? pass("Editable paths", `${paths.toLocaleString("en")} paths`) : fail("Editable paths", "No <path> elements were found."));
    if (exp.physical) {
      const w = parseFloat(root.getAttribute("width") ?? "");
      const unit = /mm$/.test(root.getAttribute("width") ?? "");
      checks.push(unit && Math.abs(w - exp.physical.widthMm) < 0.1 ? pass("Print size", `${w} mm wide`) : fail("Print size", `width="${root.getAttribute("width")}"`));
    }
    const hasBg = Array.from(doc.querySelectorAll("svg > rect")).some((r) => r.getAttribute("width") === String(exp.width ?? "") && r.getAttribute("fill"));
    if (exp.transparent !== undefined) checks.push(exp.transparent === !hasBg ? pass(exp.transparent ? "Transparent background" : "Solid backdrop") : fail(exp.transparent ? "Transparent background" : "Solid backdrop", exp.transparent ? "A backdrop rectangle is present." : "No backdrop rectangle found."));
  }

  if (exp.format === "png") {
    const info = isPng(bytes) ? readPngInfo(bytes) : null;
    if (!info) checks.push(fail("PNG signature", "The file does not start with a PNG header."));
    else {
      checks.push(pass("PNG signature"));
      if (exp.width && exp.height) {
        checks.push(info.width === exp.width && info.height === exp.height ? pass("Pixel size", `${info.width} × ${info.height} px`) : fail("Pixel size", `${info.width} × ${info.height}, expected ${exp.width} × ${exp.height}`));
      }
      if (exp.dpi) checks.push(info.dpi && Math.abs(info.dpi - exp.dpi) <= 1 ? pass("Resolution", `${info.dpi} dpi`) : fail("Resolution", `File says ${info.dpi ?? "no"} dpi, expected ${exp.dpi}`));
      checks.push(info.colorType === 6 || info.colorType === 4 ? pass("Alpha channel") : fail("Alpha channel", "The PNG has no alpha channel."));
    }
    const a = await alphaStats(blob);
    if (a && exp.transparent === false) checks.push(a.transparent === 0 ? pass("Solid backdrop", "No transparent pixels") : fail("Solid backdrop", `${((a.transparent / a.total) * 100).toFixed(1)}% of pixels are transparent`));
    else if (a && exp.transparent) checks.push(pass("Transparency", a.transparent > 0 ? `${((a.transparent / a.total) * 100).toFixed(0)}% of the canvas is transparent` : "Artwork fills the canvas"));
    if (!a) checks.push(fail("Decodes correctly", "The browser could not open the PNG."));
  }

  if (exp.format === "jpeg") {
    const info = isJpeg(bytes) ? readJpegInfo(bytes) : null;
    if (!info) checks.push(fail("JPEG signature", "The file does not look like a JPEG."));
    else {
      checks.push(pass("JPEG signature"));
      if (exp.width && exp.height) checks.push(info.width === exp.width && info.height === exp.height ? pass("Pixel size", `${info.width} × ${info.height} px`) : fail("Pixel size", `${info.width} × ${info.height}, expected ${exp.width} × ${exp.height}`));
      if (exp.dpi) checks.push(info.dpi && Math.abs(info.dpi - exp.dpi) <= 1 ? pass("Resolution", `${info.dpi} dpi`) : fail("Resolution", `File says ${info.dpi ?? "no"} dpi, expected ${exp.dpi}`));
    }
    const a = await alphaStats(blob);
    checks.push(a ? pass("Decodes correctly") : fail("Decodes correctly", "The browser could not open the JPEG."));
  }

  if (exp.format === "pdf") {
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 8));
    checks.push(head.startsWith("%PDF-") ? pass("PDF signature", head.trim()) : fail("PDF signature"));
    const tail = new TextDecoder("latin1").decode(bytes.subarray(Math.max(0, bytes.length - 64)));
    checks.push(tail.includes("%%EOF") ? pass("Complete file") : fail("Complete file", "The end-of-file marker is missing."));
    const latin = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 200_000)));
    const mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(latin);
    if (mb && exp.physical) {
      const wmm = (parseFloat(mb[1]) * 25.4) / 72;
      const hmm = (parseFloat(mb[2]) * 25.4) / 72;
      const ok = Math.abs(wmm - exp.physical.widthMm) < 1 && Math.abs(hmm - exp.physical.heightMm) < 1;
      checks.push(ok ? pass("Page size", `${wmm.toFixed(1)} × ${hmm.toFixed(1)} mm`) : fail("Page size", `${wmm.toFixed(1)} × ${hmm.toFixed(1)} mm, expected ${exp.physical.widthMm.toFixed(1)} × ${exp.physical.heightMm.toFixed(1)}`));
    } else if (mb) checks.push(pass("Page size", `${(parseFloat(mb[1]) * 25.4 / 72).toFixed(0)} × ${(parseFloat(mb[2]) * 25.4 / 72).toFixed(0)} mm`));
    const ops = await pdfVectorOps(bytes);
    if (ops) checks.push(ops.paths > 0 && ops.images === 0 ? pass("Vector artwork", `${ops.paths.toLocaleString("en")} filled paths, no embedded pictures`) : fail("Vector artwork", ops.images ? `${ops.images} embedded picture(s) found` : "No vector paths found"));
  }

  return { ok: checks.every((c) => c.ok), checks };
}
