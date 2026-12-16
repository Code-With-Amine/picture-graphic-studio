import type { ExportOptions } from "@/lib/export/exporters";

/**
 * How the customer's vector graphic is turned into a picture the owner can open from a link.
 * Tried in order until one fits the upload limit: a crisp PNG first, then smaller renders.
 * (The studio's own SVG/PDF/PNG/JPEG downloads are unaffected — this is only the optional share.)
 */
export const SHARE_ATTEMPTS: readonly Pick<ExportOptions, "format" | "scale" | "quality">[] = [
  { format: "png", scale: 2, quality: 1 },
  { format: "png", scale: 1, quality: 1 },
  { format: "jpeg", scale: 2, quality: 0.9 },
  { format: "jpeg", scale: 1, quality: 0.85 },
];

export class ShareTooLargeError extends Error {
  constructor() {
    super("This graphic is too detailed to share as a picture. Send the SVG in the WhatsApp chat instead — or simplify it with fewer colours.");
    this.name = "ShareTooLargeError";
  }
}

/** Renders with each attempt in turn and returns the first result that is small enough. */
export async function renderShareable(
  render: (attempt: (typeof SHARE_ATTEMPTS)[number]) => Promise<Blob>,
  maxBytes: number,
): Promise<Blob> {
  for (const attempt of SHARE_ATTEMPTS) {
    const blob = await render(attempt);
    if (blob.size > 0 && blob.size <= maxBytes) return blob;
  }
  throw new ShareTooLargeError();
}
