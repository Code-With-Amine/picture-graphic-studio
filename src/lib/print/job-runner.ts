/**
 * Turns the lines of a print job into the input of the job builder: for every line it fetches the artwork
 * version the order is pinned to, proves the stored files are the ones that were approved (checksum and cut
 * path fingerprint), rebuilds the cut path at the ordered size, and picks the vector or raster artwork exactly
 * as approved. Anything that cannot be processed is reported with a reason instead of being skipped silently.
 *
 * Browser-safe and free of storage and worker specifics: everything it needs comes in through `deps`.
 */
import { artworkConfigSchema } from "./schema";
import { jpegEmbedProblem, readJpegFacts } from "./image";
import { jobKeepoutMm, type JobInput, type PosterJobItem, type StickerJobDesign } from "./job";
import { OUTLINE_ALGORITHM } from "./prepare";
import type { VersionRow } from "./store";
import { boxOf, solveFinishedSize } from "./sizing";
import { GRID_FAR_MM, type StickerOutlines } from "./sticker";
import type { PosterArt } from "./pdf/poster";
import { DEFAULT_POSTER_CONFIG, type PrintSettings, type Raster, type SheetChoice, type StickerConfig } from "./types";

export type RunnerVersion = Pick<VersionRow, "id" | "version" | "kind" | "status" | "prepared_path" | "prepared_sha256" | "vector_path" | "print_mode" | "width_mm" | "height_mm" | "config" | "outline_algorithm" | "outline_fingerprint">;

export interface RunnerLine {
  id: string;
  productName: string;
  kind: "sticker" | "poster";
  sizeLabel: string;
  material: string;
  quantity: number;
  widthMm: number | null;
  heightMm: number | null;
  /** The reason the line could not be pinned to an approved version, if any. */
  problem: string | null;
  version: RunnerVersion | null;
}

export interface RunnerDeps {
  readFile(path: string): Promise<Blob>;
  decode(blob: Blob): Promise<{ raster: Raster; downscaled: boolean }>;
  outlines(o: { raster: Raster; widthMm: number; heightMm: number; config: StickerConfig; keepoutMm: number }): Promise<StickerOutlines>;
  fingerprint(o: Pick<StickerOutlines, "cutlineFlat" | "widthMm" | "heightMm">): Promise<string>;
  sha256(bytes: Uint8Array): Promise<string>;
  progress?(message: string): void;
}

export interface AssembleOptions {
  reference: string;
  createdAt: string;
  sheetChoice: SheetChoice;
  settings: PrintSettings;
  lines: RunnerLine[];
}

export interface AssembleResult {
  input: JobInput & { unprocessable: Array<{ design: string; reason: string }> };
  notes: string[];
}

/** The artwork of a traced SVG file: its markup and its own pixel size. */
export function parseVectorSvg(text: string): { inner: string; width: number; height: number } | null {
  const open = /<svg\b[^>]*>/i.exec(text);
  const close = text.lastIndexOf("</svg>");
  if (!open || close < 0) return null;
  const tag = open[0];
  const vb = /viewBox\s*=\s*"\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)\s*"/i.exec(tag);
  let width = vb ? Number(vb[3]) : Number(/\bwidth\s*=\s*"([\d.]+)(?:px)?"/i.exec(tag)?.[1]);
  let height = vb ? Number(vb[4]) : Number(/\bheight\s*=\s*"([\d.]+)(?:px)?"/i.exec(tag)?.[1]);
  if (!(width > 0) || !(height > 0)) return null;
  if (vb && (Number(vb[1]) !== 0 || Number(vb[2]) !== 0)) return null; // the writer only places art that starts at the origin
  width = Math.round(width * 1000) / 1000;
  height = Math.round(height * 1000) / 1000;
  return { inner: text.slice(open.index + tag.length, close), width, height };
}

const decodedCache = new Map<string, Promise<{ raster: Raster; downscaled: boolean }>>();
const textCache = new Map<string, Promise<string>>();

/** Approved files never change (their path contains the version id), so a decoded copy is kept for the session. */
export function clearRunnerCache() {
  decodedCache.clear();
  textCache.clear();
}

const sizeText = (w: number, h: number) => `${Math.round(w * 10) / 10} × ${Math.round(h * 10) / 10} mm`;

export async function assembleJobInput(o: AssembleOptions, deps: RunnerDeps): Promise<AssembleResult> {
  const notes: string[] = [];
  const unprocessable: Array<{ design: string; reason: string }> = [];
  const stickers = new Map<string, StickerJobDesign>();
  const posters = new Map<string, PosterJobItem>();
  const say = (m: string) => deps.progress?.(m);
  // every sticker of a job is nested with the same keep-out distance: the job's spacing, or the largest printed bleed if more
  const maxBleed = Math.max(
    0,
    ...o.lines.map((l) => {
      const c = l.version && l.kind === "sticker" ? artworkConfigSchema.safeParse(l.version.config) : null;
      return c?.success ? (c.data.sticker?.bleedMm ?? 0) : 0;
    }),
  );
  const keepout = jobKeepoutMm(o.settings, maxBleed);

  for (const line of o.lines) {
    const label = `${line.productName}${line.sizeLabel ? ` (${line.sizeLabel})` : ""}`;
    const v = line.version;
    if (line.problem || !v) {
      unprocessable.push({ design: label, reason: line.problem ?? "No approved artwork is attached to this line." });
      continue;
    }
    if (v.status === "draft") {
      unprocessable.push({ design: label, reason: "The artwork version on this line was never approved." });
      continue;
    }
    const parsed = artworkConfigSchema.safeParse(v.config);
    if (!parsed.success) {
      unprocessable.push({ design: label, reason: "The stored artwork settings are not readable. Re-approve the artwork." });
      continue;
    }
    const config = parsed.data;
    if (!v.prepared_path || !v.prepared_sha256) {
      unprocessable.push({ design: label, reason: "The approved version has no prepared file." });
      continue;
    }
    try {
      say(`Checking the approved artwork of ${line.productName}…`);
      const blob = await deps.readFile(v.prepared_path);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const sha = await deps.sha256(bytes);
      if (sha !== v.prepared_sha256) {
        unprocessable.push({ design: label, reason: "The stored artwork file does not match what was approved (its checksum changed). Re-approve the artwork." });
        continue;
      }

      if (v.kind === "sticker") {
        const sticker = config.sticker;
        if (!sticker || !v.width_mm || !v.height_mm) {
          unprocessable.push({ design: label, reason: "The sticker's approved size or border settings are missing." });
          continue;
        }
        const key = `dec:${v.prepared_path}:${v.prepared_sha256}`;
        const decoded = await (decodedCache.get(key) ?? decodedCache.set(key, deps.decode(blob)).get(key)!);
        // the cut path as approved: same picture, same settings, same size
        // (the cut path does not depend on the keep-out distance up to GRID_FAR_MM, so this is the approved one)
        const atApproved = await deps.outlines({ raster: decoded.raster, widthMm: v.width_mm, heightMm: v.height_mm, config: sticker, keepoutMm: Math.min(keepout, GRID_FAR_MM) });
        if (v.outline_algorithm !== OUTLINE_ALGORITHM) {
          unprocessable.push({ design: label, reason: "The cut-path method changed since this artwork was approved. Open the artwork and approve it again." });
          continue;
        }
        const fp = await deps.fingerprint(atApproved);
        if (fp !== v.outline_fingerprint) {
          unprocessable.push({ design: label, reason: "The cut path rebuilt from the stored files is not the one that was approved. Open the artwork and approve it again." });
          continue;
        }
        // The ordered size is the FINISHED sticker (the cut path's box, border included), which is what the
        // customer measures. The artwork is that much smaller: the border and the cut margin on both sides.
        const inset = 2 * (sticker.borderMm + sticker.cutMarginMm);
        let widthMm = v.width_mm;
        let heightMm = v.height_mm;
        let outlines = atApproved;
        if (line.widthMm || line.heightMm) {
          const kw = line.widthMm ? (line.widthMm - inset) / v.width_mm : Infinity;
          const kh = line.heightMm ? (line.heightMm - inset) / v.height_mm : Infinity;
          const k = Math.min(kw, kh);
          if (!(k > 0.05)) {
            unprocessable.push({ design: label, reason: `The ordered size (${sizeText(line.widthMm ?? line.heightMm ?? 0, line.heightMm ?? line.widthMm ?? 0)}) is not larger than the sticker's border and cut margin (${Math.round(inset * 10) / 10} mm).` });
            continue;
          }
          const drivingW = kw <= kh;
          const fit = await solveFinishedSize({
            targetMm: drivingW ? line.widthMm! : line.heightMm!,
            axis: drivingW ? "w" : "h",
            startWidthMm: v.width_mm * k,
            aspect: v.height_mm / v.width_mm,
            build: (w, h) => deps.outlines({ raster: decoded.raster, widthMm: w, heightMm: h, config: sticker, keepoutMm: keepout }),
          });
          widthMm = fit.widthMm;
          heightMm = fit.heightMm;
          outlines = fit.outlines;
          if (Math.abs(fit.errorMm) > 0.5) notes.push(`${label}: the finished size is ${sizeText(boxOf(outlines).w, boxOf(outlines).h)}, ${Math.abs(Math.round(fit.errorMm * 10) / 10)} mm ${fit.errorMm > 0 ? "over" : "under"} the ordered ${drivingW ? "width" : "height"}: the artwork's outline changes shape with size, so this was the closest match.`);
          if (line.widthMm && line.heightMm && Math.abs(line.widthMm / line.heightMm - boxOf(atApproved).w / boxOf(atApproved).h) > 0.05 * (line.widthMm / line.heightMm)) {
            notes.push(`${label}: the ordered size ${sizeText(line.widthMm, line.heightMm)} has different proportions from the artwork, so the sticker was scaled to fit inside it (${sizeText(boxOf(outlines).w, boxOf(outlines).h)}).`);
          }
        }
        let art: StickerJobDesign["art"] = { mode: "raster", raster: decoded.raster };
        if (v.print_mode === "vector") {
          if (!v.vector_path) {
            unprocessable.push({ design: label, reason: "The version is approved for vector printing but its vector file is missing." });
            continue;
          }
          const svg = await readText(deps, v.vector_path);
          const vec = parseVectorSvg(svg);
          if (!vec) {
            unprocessable.push({ design: label, reason: "The stored vector file could not be read. Open the artwork and run the vectorisation again." });
            continue;
          }
          art = { mode: "vector", inner: vec.inner, width: vec.width, height: vec.height };
        }
        const id = `${v.id}@${Math.round(widthMm * 100) / 100}`;
        const prev = stickers.get(id);
        if (outlines === atApproved && keepout > GRID_FAR_MM) outlines = await deps.outlines({ raster: decoded.raster, widthMm, heightMm, config: sticker, keepoutMm: keepout });
        const finished = boxOf(outlines);
        if (prev) prev.quantity += line.quantity;
        else stickers.set(id, { id, label: line.productName, sizeLabel: line.sizeLabel || sizeText(finished.w, finished.h), widthMm, heightMm, quantity: line.quantity, outlines, borderColor: sticker.borderColor, art });
        continue;
      }

      // ---- poster ----
      const widthMm = line.widthMm ?? v.width_mm;
      const heightMm = line.heightMm ?? v.height_mm;
      if (!widthMm || !heightMm) {
        unprocessable.push({ design: label, reason: "The poster's size is unknown. Add its width and height in millimetres to the product size." });
        continue;
      }
      const posterConfig = config.poster ?? DEFAULT_POSTER_CONFIG;
      let art: PosterArt;
      if (v.print_mode === "vector") {
        if (!v.vector_path) {
          unprocessable.push({ design: label, reason: "The version is approved for vector printing but its vector file is missing." });
          continue;
        }
        const vec = parseVectorSvg(await readText(deps, v.vector_path));
        if (!vec) {
          unprocessable.push({ design: label, reason: "The stored vector file could not be read. Open the artwork and run the vectorisation again." });
          continue;
        }
        art = { mode: "vector", inner: vec.inner, width: vec.width, height: vec.height };
      } else {
        const facts = v.prepared_path.toLowerCase().endsWith(".jpg") ? readJpegFacts(bytes) : null;
        if (facts && !jpegEmbedProblem(facts) && (facts.components === 1 || facts.components === 3)) {
          art = { mode: "jpeg", bytes, width: facts.width, height: facts.height, components: facts.components as 1 | 3 };
        } else {
          const key = `dec:${v.prepared_path}:${v.prepared_sha256}`;
          const decoded = await (decodedCache.get(key) ?? decodedCache.set(key, deps.decode(blob)).get(key)!);
          if (decoded.downscaled) notes.push(`${label}: the picture is larger than the print studio's working limit, so it was reduced slightly (still far above print resolution at this size).`);
          art = { mode: "raster", raster: decoded.raster };
        }
      }
      const id = `${v.id}@${widthMm}x${heightMm}`;
      const prev = posters.get(id);
      if (prev) prev.quantity += line.quantity;
      else posters.set(id, { id, label: line.productName, sizeLabel: line.sizeLabel || sizeText(widthMm, heightMm), quantity: line.quantity, trimWidthMm: widthMm, trimHeightMm: heightMm, art, config: posterConfig });
    } catch (e) {
      unprocessable.push({ design: label, reason: `The artwork files could not be read: ${(e as Error).message}` });
    }
  }

  return {
    input: { reference: o.reference, createdAt: o.createdAt, sheetChoice: o.sheetChoice, settings: o.settings, stickers: [...stickers.values()], posters: [...posters.values()], unprocessable },
    notes,
  };
}

async function readText(deps: RunnerDeps, path: string): Promise<string> {
  const hit = textCache.get(path);
  if (hit) return hit;
  const p = deps.readFile(path).then((b) => b.text());
  textCache.set(path, p);
  p.catch(() => textCache.delete(path));
  return p;
}
