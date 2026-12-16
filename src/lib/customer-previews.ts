/**
 * Optional uploads from visitors: a picture of how a print would look in their room, or the artwork
 * they made in the studio. Strictly opt-in — nothing here runs unless the customer ticks the box.
 *
 * The `customer-previews` bucket is public-by-URL but insert-only for visitors: each upload goes into its
 * own random UUID folder (an unguessable link), cannot be listed, replaced or deleted by anyone but the
 * owner, accepts only PNG / JPEG / WebP and is capped at 5 MB. See supabase/migrations/…_storage_buckets.sql.
 */
import { BUCKETS, publicUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { uuid } from "@/lib/uuid";

/** The bucket allows 5 MiB; stay a little under so headers and rounding never tip it over. */
export const MAX_CUSTOMER_UPLOAD_BYTES = 5 * 1024 * 1024 - 16 * 1024;

const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export type CustomerUploadKind = "room" | "artwork";

/** Uploads one image and returns the public link that goes into the WhatsApp message. */
export async function uploadCustomerImage(blob: Blob, kind: CustomerUploadKind): Promise<string> {
  const extension = EXTENSIONS[blob.type];
  if (!extension) throw new Error("Only PNG, JPEG or WebP pictures can be shared.");
  if (blob.size > MAX_CUSTOMER_UPLOAD_BYTES) throw new Error("That picture is larger than 5 MB, which is the most we can take.");

  const path = `${uuid()}/${kind}.${extension}`;
  const { error } = await createClient()
    .storage.from(BUCKETS.customerPreviews)
    .upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("bucket not found")) throw new Error("Sharing pictures isn't switched on yet. You can still send it to us in the WhatsApp chat.");
    if (message.includes("size") || message.includes("too large")) throw new Error("That picture is too large to share.");
    throw new Error("We couldn't upload the picture. Check your connection and try again.");
  }
  const url = publicUrl(BUCKETS.customerPreviews, path);
  if (!url) throw new Error("We couldn't create a link for the picture.");
  return url;
}
