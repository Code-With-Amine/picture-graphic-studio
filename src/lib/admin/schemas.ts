import { z } from "zod";
import { normalizeWhatsappNumber } from "@/lib/whatsapp";
import { SLUG_PATTERN } from "@/lib/slug";

/**
 * Validation for everything an administrator submits. The same schemas run in
 * the browser (instant feedback) and again in the Server Actions (the part that
 * counts); the database then enforces its own constraints a third time.
 */

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .optional()
    .transform((v) => (v ? v : null));

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid id");
const slug = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters")
  .max(80)
  .regex(SLUG_PATTERN, "Lowercase letters, numbers and single hyphens only");

/** A path inside a Storage bucket we created: no traversal, no odd characters. */
const storagePath = z
  .string()
  .min(3)
  .max(300)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, "Invalid file path")
  .refine((p) => !p.includes("..") && !p.includes("//"), "Invalid file path");

const cents = (label: string) => z.number({ error: `${label} must be a number` }).int(`${label} must be whole centimes`).min(0, `${label} cannot be negative`).max(100_000_000, `${label} is too large`);

export const variantSchema = z
  .object({
    id: uuid.optional(),
    size_label: text(60).min(1, "Size is required"),
    material: text(80),
    width_mm: z.number().int().min(1).max(20000).nullable().optional(),
    height_mm: z.number().int().min(1).max(20000).nullable().optional(),
    price_cents: cents("Price"),
    compare_at_price_cents: cents("Compare-at price").nullable().optional(),
    sku: optionalText(60),
    is_active: z.boolean(),
    sort_order: z.number().int().min(0).max(10_000),
  })
  .refine((v) => v.compare_at_price_cents == null || v.compare_at_price_cents > v.price_cents, {
    path: ["compare_at_price_cents"],
    message: "The old price must be higher than the price",
  });

export const imageSchema = z.object({
  id: uuid.optional(),
  path: storagePath,
  alt_text: optionalText(200),
  sort_order: z.number().int().min(0).max(1000),
});

export const productSchema = z
  .object({
    id: uuid,
    slug,
    name: text(120).min(2, "Give the product a name"),
    name_ar: optionalText(120),
    tagline: optionalText(160),
    description: optionalText(4000),
    description_ar: optionalText(4000),
    product_type: z.enum(["poster", "sticker"]),
    category_id: uuid.nullable().optional(),
    is_published: z.boolean(),
    is_featured: z.boolean(),
    is_custom_template: z.boolean(),
    artwork_path: storagePath.nullable().optional(),
    sort_order: z.number().int().min(0).max(10_000),
    seo_title: optionalText(70),
    seo_description: optionalText(170),
    variants: z.array(variantSchema).max(40, "Too many sizes (maximum 40)"),
    images: z.array(imageSchema).max(12, "Too many photos (maximum 12)"),
    collection_ids: z.array(uuid).max(40),
  })
  .superRefine((p, ctx) => {
    if (p.is_published && !p.variants.some((v) => v.is_active)) {
      ctx.addIssue({ code: "custom", path: ["variants"], message: "Add at least one active size before publishing" });
    }
    const seen = new Set<string>();
    p.variants.forEach((v, i) => {
      const key = `${v.size_label.toLowerCase()}|${v.material.toLowerCase()}`;
      if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["variants", i, "size_label"], message: "This size + material is listed twice" });
      seen.add(key);
    });
  });

export type ProductInput = z.input<typeof productSchema>;
export type ProductPayload = z.output<typeof productSchema>;

export const taxonSchema = z.object({
  id: uuid,
  slug,
  name: text(80).min(2, "Give it a name"),
  name_ar: optionalText(80),
  description: optionalText(400),
  image_path: storagePath.nullable().optional(),
  sort_order: z.number().int().min(0).max(10_000),
  is_active: z.boolean(),
});
export type TaxonPayload = z.output<typeof taxonSchema>;

const httpsUrl = (label: string) =>
  text(300)
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^https:\/\/[^\s]+$/i.test(v), `${label} must start with https://`);

export const settingsSchema = z.object({
  store_name: text(60).min(1, "Store name is required"),
  tagline: text(120).min(1, "Tagline is required"),
  whatsapp_number: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const digits = normalizeWhatsappNumber(v);
      if (!digits) {
        ctx.addIssue({ code: "custom", message: "Use the international format with country code, e.g. +212 6 12 34 56 78" });
        return z.NEVER;
      }
      return digits;
    }),
  whatsapp_greeting: text(200).min(1, "A greeting is required"),
  logo_path: storagePath.nullable().optional(),
  hero_image_path: storagePath.nullable().optional(),
  hero_eyebrow: optionalText(80),
  hero_title: optionalText(100),
  hero_subtitle: optionalText(300),
  announcement: optionalText(200),
  delivery_note: optionalText(300),
  contact_email: text(120)
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address"),
  instagram_url: httpsUrl("The Instagram link"),
  tiktok_url: httpsUrl("The TikTok link"),
  facebook_url: httpsUrl("The Facebook link"),
});
export type SettingsPayload = z.output<typeof settingsSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});

/** Flattens zod issues into { "variants.0.price_cents": "message" } for inline display. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
