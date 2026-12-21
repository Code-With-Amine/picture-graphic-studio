"use client";
/**
 * The operations behind the wizard's buttons: encode and store the production picture (and prove the stored
 * file reproduces the same cut path), store a vector, and bring a saved draft back to life.
 * Everything is plain async code over the WizardCtx so it can be tested in the browser with the memory store.
 */
import { sniffImageFile } from "@/lib/print/file";
import { readJpegFacts, jpegEmbedProblem, downscaleRgba } from "@/lib/print/image";
import { cutlineSvg, vectorSvgFile } from "@/lib/print/export";
import { jobKeepoutMm } from "@/lib/print/job";
import { parseVectorSvg } from "@/lib/print/job-runner";
import { OUTLINE_ALGORITHM, type StickerPrepInput, type StickerPrepResult } from "@/lib/print/prepare";
import { solveFinishedSize } from "@/lib/print/sizing";
import { artworkConfigSchema } from "@/lib/print/schema";
import { DEFAULT_STICKER_CONFIG, defaultArtworkConfig, type ArtworkConfig, type PrintSettings, type Raster, type StickerConfig } from "@/lib/print/types";
import type { PrintWorkerClient } from "@/lib/print/worker/client";
import type { OriginalFile, VectorWork, WizardCtx, Work } from "./wizard";
import { UNDECIDED_RASTER_REASON, emptyWork, extensionFor, mimeFor } from "./wizard";

export const stickerKeepout = (settings: PrintSettings, sticker: StickerConfig) => jobKeepoutMm(settings, sticker.bleedMm);

/** Pixels needed for the largest size this product is sold at, within sensible bounds. */
export function workingSide(settings: PrintSettings, widthsMm: Array<number | null>): number {
  const widest = Math.max(80, ...widthsMm.map((w) => w ?? 0));
  return Math.round(Math.min(4000, Math.max(1600, (widest / 25.4) * settings.maxDpi)));
}

export function fitLongest(r: Raster, side: number): Raster {
  const longest = Math.max(r.width, r.height);
  if (longest <= side) return r;
  return downscaleRgba(r, Math.max(2, Math.round((r.width * side) / longest)));
}

/** Border and cut margin on both sides: how much bigger the finished sticker is than its artwork. */
export const stickerInset = (c: StickerConfig) => 2 * (c.borderMm + c.cutMarginMm);

const finishedBox = (o: StickerPrepResult["outlines"]) => ({ w: o.bounds.maxX - o.bounds.minX, h: o.bounds.maxY - o.bounds.minY });
export { finishedBox };

/**
 * Prepares a sticker so that its FINISHED size (the cut path's box) is `finishedWidthMm`: the artwork gets
 * that width minus the border and cut margin, and one correction pass fixes shapes where the two differ.
 */
export async function prepareAtFinishedWidth(worker: PrintWorkerClient, input: Omit<StickerPrepInput, "widthMm">, finishedWidthMm: number): Promise<StickerPrepResult> {
  const first = await worker.call("prepareSticker", { ...input, widthMm: Math.max(2, finishedWidthMm - stickerInset(input.config)) });
  const fit = await solveFinishedSize({
    targetMm: finishedWidthMm,
    axis: "w",
    startWidthMm: first.widthMm,
    aspect: first.artwork.height / first.artwork.width,
    first: first.outlines,
    build: (widthMm, heightMm) => worker.call("outlines", { raster: first.artwork, widthMm, heightMm, config: input.config, keepoutMm: input.keepoutMm }),
  });
  return fit.outlines === first.outlines ? first : { ...first, widthMm: fit.widthMm, heightMm: fit.heightMm, outlines: fit.outlines };
}

async function fromBlob(worker: PrintWorkerClient, blob: Blob, name: string, mime: string): Promise<OriginalFile> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const facts = sniffImageFile(bytes, name, mime);
  const dec = await worker.call("decode", { blob });
  const alpha = await worker.call("alpha", { raster: dec.raster });
  const copy = bytes.slice();
  const sha256 = await worker.call("sha256", { bytes: copy }, { transfer: [copy.buffer] });
  return { blob, name, facts, raster: dec.raster, alpha, downscaled: dec.downscaled, sha256 };
}

/** Reads and checks a file the administrator picked. Throws a message fit for the screen. */
export async function readOriginal(worker: PrintWorkerClient, file: File): Promise<OriginalFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const facts = sniffImageFile(bytes, file.name, file.type);
  if (facts.format === "svg") throw new Error("SVG originals are not supported here yet. Export the artwork as a PNG with transparency, or as a high-resolution JPEG, and upload that.");
  if (facts.format === "unknown" || facts.errors.length) throw new Error(facts.errors[0] ?? "This file is not a PNG, JPEG, WebP or GIF picture.");
  return fromBlob(worker, file, file.name, file.type);
}

export async function storeOriginal(ctx: WizardCtx, o: OriginalFile) {
  const ext = extensionFor(o.facts.format);
  const mime = mimeFor(o.facts.format);
  const path = await ctx.putFile(`original.${ext}`, o.blob, mime);
  const keepKind = ctx.config.kind;
  const config: ArtworkConfig = { ...defaultArtworkConfig(keepKind), ...(keepKind === "poster" ? { poster: ctx.config.poster } : {}) };
  ctx.setConfig(() => config);
  await ctx.save({
    original_path: path,
    original_name: o.name.slice(0, 200),
    original_mime: mime,
    original_bytes: o.blob.size,
    original_sha256: o.sha256,
    original_width_px: o.facts.width || o.raster.width,
    original_height_px: o.facts.height || o.raster.height,
    has_alpha: o.alpha.verdict === "cutout",
    // everything derived from an older original is no longer true
    prepared_path: null, prepared_sha256: null, prepared_width_px: null, prepared_height_px: null,
    vector_path: null, vector_sha256: null, vector_settings: null, vector_stats: null,
    cutline_path: null, outline_algorithm: null, outline_fingerprint: null, width_mm: null, height_mm: null,
    print_mode: null, print_mode_reason: null, mockups: [], source_kind: null,
    processing: "uploaded", processing_error: null, config,
  });
}

const blobOfBytes = (bytes: Uint8Array, type: string) => new Blob([bytes as BlobPart], { type });

async function shaOf(worker: PrintWorkerClient, bytes: Uint8Array): Promise<string> {
  const copy = bytes.slice();
  return worker.call("sha256", { bytes: copy }, { transfer: [copy.buffer] });
}

export async function sha256OfBlob(worker: PrintWorkerClient, blob: Blob): Promise<string> {
  return shaOf(worker, new Uint8Array(await blob.arrayBuffer()));
}

/**
 * Stores the production picture of the draft. For a sticker it also stores the standalone cut path and proves
 * that the stored picture, read back, gives exactly the cut path that was approved on screen.
 */
export async function savePrepared(ctx: WizardCtx, say: (m: string) => void): Promise<void> {
  const { work, config, row, worker } = ctx;
  const source = work.source;
  if (ctx.kind === "sticker") {
    const prep = work.prep;
    const sticker = config.sticker;
    if (!prep || !sticker || !source) throw new Error("Prepare the sticker first.");
    say("Encoding the production picture…");
    const dpi = Math.max(1, Math.round(prep.artwork.width / (prep.widthMm / 25.4)));
    const png = await worker.call("encodePng", { raster: prep.artwork, dpi });
    const blob = blobOfBytes(png, "image/png");
    const sha = await shaOf(worker, png);
    const fp = await worker.call("fingerprint", prep.outlines);
    say("Checking that the stored picture reproduces the cut path…");
    const back = await worker.call("decode", { blob });
    const again = await worker.call("outlines", { raster: back.raster, widthMm: prep.widthMm, heightMm: prep.heightMm, config: sticker, keepoutMm: stickerKeepout(ctx.settings, sticker) });
    if ((await worker.call("fingerprint", again)) !== fp) throw new Error("The stored picture does not reproduce the cut path shown on screen, so it was not saved. Try again; if it keeps happening, change the artwork slightly.");
    say("Saving…");
    const preparedPath = await ctx.putFile("prepared.png", blob, "image/png");
    const cutPath = await ctx.putFile("cutline.svg", new Blob([cutlineSvg(prep.outlines, ctx.settings.cutline, `${ctx.productName} cut path`)], { type: "image/svg+xml" }), "image/svg+xml");
    const box = finishedBox(prep.outlines);
    const cfg: ArtworkConfig = { ...config, source, sticker, reviewedSizeMm: { width: Math.max(5, Math.round(box.w * 100) / 100), height: Math.max(5, Math.round(box.h * 100) / 100) } };
    const sameArt = row.prepared_sha256 === sha;
    const keepVector = sameArt && !!row.vector_path;
    ctx.setConfig(() => (keepVector ? cfg : { ...cfg, vector: undefined, print: { mode: "raster" } }));
    await ctx.save({
      prepared_path: preparedPath, prepared_sha256: sha, prepared_width_px: prep.artwork.width, prepared_height_px: prep.artwork.height,
      width_mm: prep.widthMm, height_mm: prep.heightMm, cutline_path: cutPath,
      outline_algorithm: OUTLINE_ALGORITHM, outline_fingerprint: fp, source_kind: source, processing: "prepared", processing_error: null,
      config: keepVector ? cfg : { ...cfg, vector: undefined, print: { mode: "raster" } },
      ...(keepVector ? {} : { vector_path: null, vector_sha256: null, vector_settings: null, vector_stats: null, print_mode: "raster" as const, print_mode_reason: UNDECIDED_RASTER_REASON }),
    });
    ctx.setWork({ preparedBlob: blob, preparedSaved: true, galleryStale: work.gallery.length > 0 || ctx.galleryRows.some((r) => r.kind), vector: keepVector ? work.vector : null });
    return;
  }

  // ---- poster: keep a JPEG's bytes exactly as they are when they can be embedded, otherwise a lossless PNG ----
  const o = work.original;
  const raster = work.posterRaster;
  const poster = config.poster;
  if (!o || !raster || !poster || !(work.widthMm > 0) || !(work.heightMm > 0)) throw new Error("Choose the poster size first.");
  say("Preparing the poster picture…");
  let blob: Blob;
  let name: string;
  let type: string;
  let wPx = raster.width;
  let hPx = raster.height;
  const original = new Uint8Array(await o.blob.arrayBuffer());
  const jf = o.facts.format === "jpeg" ? readJpegFacts(original) : null;
  if (jf && !jpegEmbedProblem(jf) && !o.downscaled) {
    blob = o.blob;
    name = "prepared.jpg";
    type = "image/jpeg";
    wPx = jf.width;
    hPx = jf.height;
  } else {
    const dpi = Math.max(1, Math.round(raster.width / (work.widthMm / 25.4)));
    const png = await worker.call("encodePng", { raster, dpi });
    blob = blobOfBytes(png, "image/png");
    name = "prepared.png";
    type = "image/png";
  }
  const sha = await sha256OfBlob(worker, blob);
  say("Saving…");
  const path = await ctx.putFile(name, blob, type);
  const sameArt = row.prepared_sha256 === sha;
  const keepVector = sameArt && !!row.vector_path;
  const cfg: ArtworkConfig = { ...config, poster, reviewedSizeMm: { width: work.widthMm, height: work.heightMm } };
  const next = keepVector ? cfg : { ...cfg, vector: undefined, print: { mode: "raster" as const } };
  ctx.setConfig(() => next);
  await ctx.save({
    prepared_path: path, prepared_sha256: sha, prepared_width_px: wPx, prepared_height_px: hPx, width_mm: work.widthMm, height_mm: work.heightMm,
    outline_algorithm: null, outline_fingerprint: null, cutline_path: null, source_kind: "poster", processing: "prepared", processing_error: null, config: next,
    ...(keepVector ? {} : { vector_path: null, vector_sha256: null, vector_settings: null, vector_stats: null, print_mode: "raster" as const, print_mode_reason: UNDECIDED_RASTER_REASON }),
  });
  ctx.setWork({ preparedBlob: blob, preparedSaved: true, galleryStale: work.gallery.length > 0 || ctx.galleryRows.some((r) => r.kind), vector: keepVector ? work.vector : null });
}

export async function saveVector(ctx: WizardCtx, mode: "vector" | "raster", reason: string, approved: boolean, vec?: VectorWork): Promise<void> {
  const { work, config, worker } = ctx;
  if (mode === "raster") {
    const cfg: ArtworkConfig = { ...config, vector: undefined, print: { mode: "raster" } };
    ctx.setConfig(() => cfg);
    await ctx.save({ vector_path: null, vector_sha256: null, vector_settings: null, vector_stats: null, print_mode: "raster", print_mode_reason: reason.slice(0, 300), config: cfg, processing: "prepared" });
    ctx.setWork({ vector: null });
    return;
  }
  const v = vec ?? work.vector;
  if (!v) throw new Error("Trace the artwork first.");
  const svg = vectorSvgFile(v.inner, v.width, v.height);
  const bytes = new TextEncoder().encode(svg);
  const sha = await shaOf(worker, bytes);
  const path = await ctx.putFile("vector.svg", new Blob([svg], { type: "image/svg+xml" }), "image/svg+xml");
  const cfg: ArtworkConfig = { ...config, vector: { approved, settings: v.settings, fidelity: v.fidelity.score, recommended: "vector", reason: reason.slice(0, 300) }, print: { mode: "vector" } };
  ctx.setConfig(() => cfg);
  await ctx.save({
    vector_path: path, vector_sha256: sha, vector_settings: v.settings as unknown as Record<string, unknown>,
    vector_stats: { paths: v.paths, colors: v.colors, fidelity: v.fidelity.score, psnr: Number.isFinite(v.fidelity.psnr) ? Math.round(v.fidelity.psnr * 10) / 10 : null },
    print_mode: "vector", print_mode_reason: reason.slice(0, 300), config: cfg, processing: "vectorized", processing_error: null,
  });
  ctx.setWork({ vector: { ...v, saved: true } });
}

/** Brings a saved draft (or approved version) back into memory: its original, prepared picture and vector. */
export async function restoreWork(ctx: Omit<WizardCtx, "work" | "setWork" | "go" | "save" | "putFile" | "setConfig" | "publish" | "gallery" | "galleryRows" | "setGalleryRows">, say: (m: string) => void): Promise<Partial<Work>> {
  const { row, store, worker } = ctx;
  const out: Partial<Work> = { ...emptyWork() };
  const parsed = artworkConfigSchema.safeParse(row.config);
  const config = parsed.success ? parsed.data : ctx.config;
  if (row.original_path) {
    say("Loading the original…");
    out.original = await fromBlob(worker, await store.readFile(row.original_path), row.original_name ?? "original", row.original_mime ?? "");
  }
  if (row.prepared_path && row.prepared_sha256) {
    say("Loading the prepared picture…");
    const blob = await store.readFile(row.prepared_path);
    const dec = await worker.call("decode", { blob });
    out.preparedBlob = blob;
    out.preparedSaved = true;
    out.source = config.source ?? null;
    if (row.kind === "sticker" && config.sticker && row.width_mm && row.height_mm) {
      const outlines = await worker.call("outlines", { raster: dec.raster, widthMm: row.width_mm, heightMm: row.height_mm, config: config.sticker, keepoutMm: stickerKeepout(ctx.settings, config.sticker) });
      const alpha = await worker.call("alpha", { raster: dec.raster, threshold: config.sticker.alphaThreshold });
      out.prep = { artwork: dec.raster, widthMm: row.width_mm, heightMm: row.height_mm, outlines, alpha, notes: [] };
      out.cutout = config.source === "background-removed" ? dec.raster : null;
      out.widthMm = Math.round((outlines.bounds.maxX - outlines.bounds.minX) * 10) / 10;
      out.heightMm = Math.round((outlines.bounds.maxY - outlines.bounds.minY) * 10) / 10;
    } else {
      out.posterRaster = out.original?.raster ?? dec.raster;
      out.widthMm = row.width_mm ?? 0;
      out.heightMm = row.height_mm ?? 0;
    }
  } else if (row.kind === "poster" && out.original) {
    out.posterRaster = out.original.raster;
  }
  if (row.vector_path) {
    say("Loading the vector…");
    const svg = await (await store.readFile(row.vector_path)).text();
    const v = parseVectorSvg(svg);
    const stats = (row.vector_stats ?? {}) as Record<string, number | null>;
    if (v) {
      const vw: VectorWork = {
        svg, ...v, settings: (row.vector_settings ?? config.vector?.settings ?? {}) as VectorWork["settings"],
        paths: Number(stats.paths ?? 0), colors: Number(stats.colors ?? 0),
        fidelity: { score: Number(stats.fidelity ?? config.vector?.fidelity ?? 0), psnr: stats.psnr ?? Infinity, meanError: 0 }, saved: true,
      };
      out.vector = vw;
    }
  }
  return out;
}

export const stickerDefaults = (): StickerConfig => ({ ...DEFAULT_STICKER_CONFIG });

/** Draws an SVG document into a raster of the given size (browser only). */
export async function rasterizeSvg(svg: string, width: number, height: number): Promise<Raster> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, width, height);
    const d = g.getImageData(0, 0, width, height);
    return { width, height, data: d.data };
  } finally {
    URL.revokeObjectURL(url);
  }
}
