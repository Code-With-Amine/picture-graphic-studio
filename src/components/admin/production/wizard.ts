import type { FileFacts } from "@/lib/print/file";
import type { AlphaAnalysis } from "@/lib/print/alpha";
import type { Fidelity } from "@/lib/print/fidelity";
import type { GalleryBackend, GalleryRow } from "@/lib/gallery/backend";
import type { GalleryPicture } from "@/lib/gallery/generate";
import type { FrameColor } from "@/lib/gallery/frame";
import type { StickerPrepResult } from "@/lib/print/prepare";
import type { ProductKind, ProductionStore, VersionRow } from "@/lib/print/store";
import type { ArtworkConfig, PrintSettings, Raster, StickerSource } from "@/lib/print/types";
import type { VersionPatch } from "@/lib/print/schema";
import type { PrintWorkerClient } from "@/lib/print/worker/client";
import type { VectorSettings } from "@/lib/vector/types";

export type StageId = "upload" | "detect" | "prepare" | "vectorize" | "gallery" | "review" | "publish";

export interface OriginalFile {
  blob: Blob;
  name: string;
  facts: FileFacts;
  raster: Raster;
  alpha: AlphaAnalysis;
  /** The picture was reduced to stay under the working limit; the original file itself is untouched. */
  downscaled: boolean;
  sha256: string;
}

export interface VectorWork {
  svg: string;
  inner: string;
  width: number;
  height: number;
  settings: VectorSettings;
  paths: number;
  colors: number;
  fidelity: Fidelity;
  /** Already stored with the version (and therefore not traced again). */
  saved: boolean;
}

/** A gallery picture made in this session. It reaches the shop only when the administrator saves it. */
export interface GalleryDraft extends GalleryPicture {
  /** The administrator looked at it and wants it in the gallery. */
  keep: boolean;
}

/** Everything the screens are working with right now. Saved pieces are also in the store. */
export interface Work {
  original: OriginalFile | null;
  source: StickerSource | null;
  /** Sticker: the picture with its background removed. */
  cutout: Raster | null;
  /** Sticker: rounded corners for a kept-whole picture, mm. */
  cornerMm: number;
  /** Sticker: the latest preparation (production raster + outlines). */
  prep: StickerPrepResult | null;
  /** Poster: the picture the print file carries. */
  posterRaster: Raster | null;
  preparedBlob: Blob | null;
  preparedSaved: boolean;
  vector: VectorWork | null;
  /** Gallery pictures rendered in this session, saved or not. */
  gallery: GalleryDraft[];
  /** The artwork or its settings changed after the gallery was made. */
  galleryStale: boolean;
  /** The frame the poster pictures show (presentation only; it is not printed). */
  frameColor: FrameColor;
  /** A reference size for the sticker/poster (mm). */
  widthMm: number;
  heightMm: number;
}

export const emptyWork = (): Work => ({ original: null, source: null, cutout: null, cornerMm: 3, prep: null, posterRaster: null, preparedBlob: null, preparedSaved: false, vector: null, gallery: [], galleryStale: false, frameColor: "black", widthMm: 0, heightMm: 0 });

export interface VariantInfo {
  sizeLabel: string;
  material: string;
  widthMm: number | null;
  heightMm: number | null;
}

export interface WizardCtx {
  productId: string;
  productName: string;
  kind: ProductKind;
  variants: VariantInfo[];
  settings: PrintSettings;
  store: ProductionStore;
  worker: PrintWorkerClient;
  row: VersionRow;
  /** Persists a change to the draft and updates `row`. */
  save(patch: VersionPatch): Promise<VersionRow>;
  /** Stores a file of this version and returns its path. */
  putFile(name: string, blob: Blob, contentType: string): Promise<string>;
  work: Work;
  setWork(update: Partial<Work> | ((w: Work) => Partial<Work>)): void;
  /** The version's settings JSON as it is right now. */
  config: ArtworkConfig;
  setConfig(update: (c: ArtworkConfig) => ArtworkConfig): void;
  go(stage: StageId): void;
  isPublished: boolean;
  /** Templates feed "Create your own artwork" and are never listed in the shop. */
  isTemplate: boolean;
  /** Approves this draft for production: from then on orders use it and it can no longer change. */
  approve(): Promise<void>;
  /** Publishes or unpublishes the product (only offered once a version is approved). */
  publish?(publish: boolean, options?: { allowIncompleteGallery?: boolean }): Promise<void>;
  /** Saves gallery pictures to the shop. Absent in the local test page. */
  gallery?: GalleryBackend;
  /** The pictures the product has in the shop right now (generated ones and the administrator's own). */
  galleryRows: GalleryRow[];
  setGalleryRows(rows: GalleryRow[]): void;
}

export const extensionFor = (format: string): string => (format === "jpeg" ? "jpg" : format === "unknown" ? "bin" : format);
export const mimeFor = (format: string): string => (format === "jpeg" ? "image/jpeg" : `image/${format}`);

export function dpiAt(widthPx: number, widthMm: number): number {
  return Math.round(widthPx / (widthMm / 25.4));
}

/** The reason saved when a freshly prepared picture has not been looked at in the Vectorise stage yet. */
export const UNDECIDED_RASTER_REASON = "Not traced yet: the high-resolution picture is printed.";

/** True once the Vectorise decision (traced, or keep the high-resolution picture) has been made for the saved picture. */
export function vectorDecided(row: Pick<VersionRow, "processing" | "print_mode" | "print_mode_reason"> | null | undefined): boolean {
  if (!row?.print_mode) return false;
  if (row.processing === "vectorized" || row.processing === "ready") return true;
  return row.print_mode === "raster" && row.processing === "prepared" && row.print_mode_reason !== UNDECIDED_RASTER_REASON;
}

export const mmText = (n: number) => `${Math.round(n * 10) / 10} mm`;
