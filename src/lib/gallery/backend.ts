"use client";
/**
 * Saves generated gallery pictures to the shop: uploads each JPEG to the public `product-images` bucket as the
 * signed-in administrator, then asks the server to link them to the product. This is the one path by which a
 * generated picture reaches visitors; the file name carries the picture's hash, so saving the same picture twice
 * is harmless.
 */
import { uploadObject } from "@/lib/admin/upload";
import { BUCKETS } from "@/lib/storage";
import type { GalleryResult, GalleryRow } from "@/app/admin/_actions/gallery";
import type { GalleryPicture } from "./generate";
import { galleryPath } from "./kinds";

export type { GalleryRow };

export interface GalleryActions {
  list(productId: string): Promise<GalleryResult>;
  save(productId: string, items: Array<{ kind: GalleryPicture["kind"]; path: string }>): Promise<GalleryResult>;
  removeGenerated(productId: string): Promise<GalleryResult>;
}

export interface GalleryBackend {
  list(): Promise<GalleryRow[]>;
  /** Uploads and links the pictures; each replaces the generated picture of its kind. */
  save(pictures: GalleryPicture[]): Promise<GalleryRow[]>;
  removeGenerated(): Promise<GalleryRow[]>;
}

const unwrap = (r: GalleryResult): GalleryRow[] => {
  if (!r.ok) throw new Error(r.error);
  return r.rows;
};

export function createGalleryBackend(productId: string, actions: GalleryActions): GalleryBackend {
  return {
    async list() {
      return unwrap(await actions.list(productId));
    },
    async save(pictures) {
      const items = [];
      for (const p of pictures) {
        const path = galleryPath(productId, p.kind, p.sha256);
        try {
          await uploadObject(BUCKETS.productImages, path, p.blob, "image/jpeg");
        } catch (e) {
          // the same picture (same hash) is already there: nothing to upload
          if (!/already exists|duplicate/i.test((e as Error).message)) throw e;
        }
        items.push({ kind: p.kind, path });
      }
      return unwrap(await actions.save(productId, items));
    },
    async removeGenerated() {
      return unwrap(await actions.removeGenerated(productId));
    },
  };
}
