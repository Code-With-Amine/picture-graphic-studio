"use client";
/**
 * Builds the gallery source straight from a product's own photo, with no print preparation needed: a poster's
 * photo is the artwork; a sticker's photo goes through the same cut-out and die-cut border steps the print
 * studio uses. The photo itself is never changed.
 */
import { stickerDecal } from "@/lib/print/mockup/decal";
import { DEFAULT_STICKER_CONFIG, type Raster } from "@/lib/print/types";
import type { PrintWorkerClient } from "@/lib/print/worker/client";
import { hashString } from "./kit";
import type { GallerySource } from "./generate";
import { loadPosterScenes } from "./scene-library";
import { posterArtCanvas } from "./source";

export async function fetchPhoto(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`The product photo could not be loaded (${r.status}).`);
  return r.blob();
}

export async function posterSource(photo: Blob, seedKey: string): Promise<GallerySource> {
  const bmp = await createImageBitmap(photo, { imageOrientation: "from-image" });
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  const raster: Raster = { width: c.width, height: c.height, data: c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data };
  const seed = hashString(seedKey);
  // the wall and lifestyle pictures use the built-in room photographs
  const scenes = await loadPosterScenes(seed);
  return { product: "poster", art: posterArtCanvas(raster), seed, scenes };
}

export interface StickerAnalysis {
  raster: Raster;
  /** The photo already has a transparent background. */
  cutout: boolean;
  /** The photo with its background removed, when it had none. */
  removed: Raster | null;
  recommendation: "good" | "review" | "complex" | null;
}

export async function analyseSticker(worker: PrintWorkerClient, photo: Blob): Promise<StickerAnalysis> {
  const dec = await worker.call("decode", { blob: photo });
  const alpha = await worker.call("alpha", { raster: dec.raster });
  if (alpha.verdict === "cutout") return { raster: dec.raster, cutout: true, removed: null, recommendation: null };
  const m = await worker.call("matte", { raster: dec.raster });
  return { raster: dec.raster, cutout: false, removed: m.raster, recommendation: m.recommendation };
}

export async function stickerSource(worker: PrintWorkerClient, a: StickerAnalysis, choice: "transparent" | "background-removed" | "whole-image", widthMm: number, seedKey: string): Promise<GallerySource> {
  const raster = choice === "background-removed" ? a.removed! : a.raster;
  const prep = await worker.call("prepareSticker", { source: choice, raster, widthMm: Math.max(30, Math.min(110, widthMm)) - 5, config: DEFAULT_STICKER_CONFIG, keepoutMm: 3, cornerMm: 3 });
  const decal = stickerDecal({ artwork: prep.artwork, outlines: prep.outlines, borderColor: DEFAULT_STICKER_CONFIG.borderColor });
  return { product: "sticker", decal, seed: hashString(seedKey) };
}
