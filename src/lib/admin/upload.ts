"use client";

import { createClient } from "@/lib/supabase/client";
import { safeFileName, type BucketId } from "@/lib/storage";

/**
 * Browser-side helpers for the administrator's uploads. Files go straight from
 * the browser to Supabase Storage with the signed-in administrator's session;
 * Row Level Security on storage.objects decides whether the upload is allowed.
 */

export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
export const MAX_IMAGE_SOURCE_BYTES = 30 * 1024 * 1024;
export const MAX_PRINT_FILE_BYTES = 50 * 1024 * 1024;

const randomId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}${Math.random().toString(16).slice(2)}`);

export function checkImageFile(file: File): string | null {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return `${file.name}: only JPEG, PNG, WebP or AVIF images can be used.`;
  if (file.size > MAX_IMAGE_SOURCE_BYTES) return `${file.name} is larger than 30 MB. Please export a smaller version.`;
  return null;
}

export interface ResizedImage {
  blob: Blob;
  extension: "webp" | "png" | "jpg";
  width: number;
  height: number;
}

/**
 * Downsizes a photo so the shop stays fast (longest edge `maxEdge`) and re-encodes
 * it as WebP. Transparency is preserved; browsers without WebP encoding fall back
 * to PNG (when the image has transparency) or JPEG.
 */
export async function resizeImage(file: File, { maxEdge = 2000, quality = 0.86 }: { maxEdge?: number; quality?: number } = {}): Promise<ResizedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser could not process this image.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);

    const toBlob = (type: string, q?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, q));
    const webp = await toBlob("image/webp", quality);
    if (webp && webp.type === "image/webp") return { blob: webp, extension: "webp", width, height };

    const hasAlpha = file.type === "image/png" || file.type === "image/webp" || file.type === "image/avif";
    const fallback = await toBlob(hasAlpha ? "image/png" : "image/jpeg", quality);
    if (!fallback) throw new Error("Your browser could not process this image.");
    return { blob: fallback, extension: hasAlpha ? "png" : "jpg", width, height };
  } finally {
    bitmap.close();
  }
}

export async function uploadObject(bucket: BucketId, path: string, body: Blob, contentType: string): Promise<void> {
  const { error } = await createClient().storage.from(bucket).upload(path, body, {
    contentType,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error(`Upload failed (${path.split("/").pop()}): ${error.message}`);
}

/** Resizes and uploads one image; returns the storage path to save with the product. */
export async function uploadImage(bucket: BucketId, folder: string, file: File, options?: { maxEdge?: number; quality?: number }): Promise<string> {
  const { blob, extension } = await resizeImage(file, options);
  const path = `${folder}/${randomId()}.${extension}`;
  await uploadObject(bucket, path, blob, blob.type);
  return path;
}

/** Original print files are stored as they are, in the private bucket, under the product's folder. */
export async function uploadPrintFile(productId: string, file: File): Promise<{ path: string; originalName: string; mimeType: string | null; sizeBytes: number }> {
  if (file.size > MAX_PRINT_FILE_BYTES) throw new Error(`${file.name} is larger than 50 MB.`);
  const path = `${productId}/${randomId().slice(0, 8)}-${safeFileName(file.name, "design")}`;
  await uploadObject("product-designs", path, file, file.type || "application/octet-stream");
  return { path, originalName: file.name, mimeType: file.type || null, sizeBytes: file.size };
}

export async function removeObjects(bucket: BucketId, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  await createClient().storage.from(bucket).remove(paths);
}

/** Short-lived link to a private print file (administrators only; RLS decides). */
export async function printFileLink(path: string): Promise<string> {
  const { data, error } = await createClient().storage.from("product-designs").createSignedUrl(path, 60);
  if (error || !data) throw new Error("Could not create a download link for this file.");
  return data.signedUrl;
}
