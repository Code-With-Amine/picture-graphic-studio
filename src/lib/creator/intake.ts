/** Which files the studio accepts. The real safety net is the megapixel check in `vector/decode.ts`. */
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/avif"];
export const ACCEPT_ATTR = ACCEPTED_TYPES.join(",");
export const MAX_BYTES = 40 * 1024 * 1024;

export function validateFile(file: File): string | null {
  if (!file.type.startsWith("image/")) return "That isn't a picture. Try a PNG, JPEG, WebP, GIF, BMP or AVIF.";
  if (!ACCEPTED_TYPES.includes(file.type)) return `${file.type.replace("image/", "").toUpperCase()} isn't supported yet. Use PNG, JPEG, WebP, GIF, BMP or AVIF.`;
  if (file.size > MAX_BYTES) return `That file is ${Math.round(file.size / 1048576)} MB — the limit is ${MAX_BYTES / 1048576} MB. Export a smaller copy and try again.`;
  if (file.size === 0) return "That file is empty.";
  return null;
}
