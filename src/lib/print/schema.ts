/**
 * Validation for everything the print-production screens send to the server. The same schemas run
 * in the browser and again in the Server Actions; the database enforces its own constraints last.
 */
import { z } from "zod";
import { STICKER_LIMITS } from "./types";

const hex6 = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #ffffff");
const sha256 = z.string().regex(/^[0-9a-f]{64}$/, "Invalid checksum");
const fingerprint = z.string().regex(/^[0-9a-f]{32}$/, "Invalid fingerprint");
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid id");
const range = (r: readonly [number, number]) => z.number().min(r[0]).max(r[1]);
const px = z.number().int().min(1).max(100000);
const mm = z.number().min(5).max(5000);

/** <product id>/<version id>/<file> inside the print-production bucket. */
export const versionFilePath = z.string().max(200).regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/, "Invalid file path");

export const stickerConfigSchema = z.object({
  borderMm: range(STICKER_LIMITS.borderMm),
  borderColor: hex6,
  cutMarginMm: range(STICKER_LIMITS.cutMarginMm),
  bleedMm: range(STICKER_LIMITS.bleedMm),
  smoothMm: range(STICKER_LIMITS.smoothMm),
  alphaThreshold: z.number().int().min(STICKER_LIMITS.alphaThreshold[0]).max(STICKER_LIMITS.alphaThreshold[1]),
  speckMm2: z.number().min(0).max(100),
  previewShadow: z.boolean(),
  showCutline: z.boolean(),
});

export const posterConfigSchema = z.object({
  frame: z.object({
    enabled: z.boolean(),
    colorId: z.enum(["white", "black", "cream", "custom"]),
    color: hex6,
    thicknessMode: z.enum(["percent", "mm"]),
    thickness: z.number().min(0).max(200),
    fit: z.enum(["contain", "cover"]),
    printed: z.boolean(),
  }),
  bleedMm: z.number().min(0).max(10),
});

export const artworkConfigSchema = z.object({
  schema: z.literal(1),
  kind: z.enum(["sticker", "poster"]),
  source: z.enum(["transparent", "background-removed", "whole-image"]).optional(),
  sticker: stickerConfigSchema.optional(),
  poster: posterConfigSchema.optional(),
  vector: z
    .object({
      approved: z.boolean(),
      settings: z.unknown().optional(),
      fidelity: z.number().min(0).max(100).nullable().optional(),
      recommended: z.enum(["vector", "raster"]).optional(),
      reason: z.string().max(300).optional(),
    })
    .optional(),
  print: z.object({ mode: z.enum(["vector", "raster"]) }),
  reviewedSizeMm: z.object({ width: mm, height: mm }).optional(),
});

export const mockupEntrySchema = z.object({
  kind: z.enum(["laptop", "phone", "notebook", "wall"]),
  path: versionFilePath,
  width: z.number().int().min(1).max(8000),
  height: z.number().int().min(1).max(8000),
  sha256: sha256.optional(),
  /** The administrator looked at it and kept it. */
  approved: z.boolean().optional(),
});
export type MockupEntry = z.infer<typeof mockupEntrySchema>;

const record = z.record(z.string(), z.unknown());

/** What a client may change on a DRAFT version. Status and approval fields are not in here on purpose. */
export const versionPatchSchema = z
  .object({
    processing: z.enum(["uploaded", "prepared", "vectorized", "failed"]),
    processing_error: z.string().max(500).nullable(),
    source_kind: z.enum(["transparent", "background-removed", "whole-image", "poster"]).nullable(),
    original_path: versionFilePath.nullable(),
    original_name: z.string().max(200).nullable(),
    original_mime: z.string().max(120).nullable(),
    original_bytes: z.number().int().min(0).nullable(),
    original_sha256: sha256.nullable(),
    original_width_px: px.nullable(),
    original_height_px: px.nullable(),
    has_alpha: z.boolean().nullable(),
    prepared_path: versionFilePath.nullable(),
    prepared_sha256: sha256.nullable(),
    prepared_width_px: px.nullable(),
    prepared_height_px: px.nullable(),
    vector_path: versionFilePath.nullable(),
    vector_sha256: sha256.nullable(),
    vector_settings: record.nullable(),
    vector_stats: record.nullable(),
    print_mode: z.enum(["vector", "raster"]).nullable(),
    print_mode_reason: z.string().max(300).nullable(),
    cutline_path: versionFilePath.nullable(),
    outline_algorithm: z.number().int().min(1).nullable(),
    outline_fingerprint: fingerprint.nullable(),
    width_mm: mm.nullable(),
    height_mm: mm.nullable(),
    config: artworkConfigSchema,
    mockups: z.array(mockupEntrySchema).max(12),
    review_note: z.string().max(500).nullable(),
  })
  .partial()
  .strict();
export type VersionPatch = z.infer<typeof versionPatchSchema>;

export const cutlineSchema = z.object({
  mode: z.enum(["spot", "rgb"]),
  spotName: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9 _.-]+$/, "Letters, numbers, spaces, dots, dashes and underscores only"),
  layerName: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9 _.-]+$/, "Letters, numbers, spaces, dots, dashes and underscores only"),
  alt: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1)]),
  rgb: hex6,
  strokePt: z.number().min(0.05).max(5),
  overprint: z.boolean(),
});

export const printSettingsSchema = z.object({
  defaultSheet: z.enum(["auto", "A4", "A3"]),
  marginMm: z.number().min(0).max(50),
  minSpacingMm: z.number().min(0.5).max(30),
  allowRotation: z.boolean(),
  rotationStepDeg: z.union([z.literal(90), z.literal(45), z.literal(30), z.literal(15)]),
  maxDpi: z.number().int().min(150).max(1200),
  slug: z.boolean(),
  cutline: cutlineSchema,
});

export const printJobLineSchema = z.object({
  product_id: uuid.nullable().optional(),
  variant_id: uuid.nullable().optional(),
  product_name: z.string().trim().max(200),
  kind: z.enum(["sticker", "poster"]),
  size_label: z.string().trim().max(80).optional(),
  material: z.string().trim().max(80).optional(),
  width_mm: mm.nullable().optional(),
  height_mm: mm.nullable().optional(),
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(10000, "Quantity is too large"),
});

export const createPrintJobSchema = z.object({
  reference: z.string().trim().min(1, "Enter the order reference").max(64),
  sheet_choice: z.enum(["auto", "A4", "A3"]),
  note: z.string().trim().max(500).optional(),
  lines: z.array(printJobLineSchema).min(1, "Add at least one item").max(200),
});
export type CreatePrintJobInput = z.infer<typeof createPrintJobSchema>;

export const jobFileRecordSchema = z.object({
  name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/),
  kind: z.enum(["stickers", "cutlines", "poster", "summary", "summary-csv"]),
  format: z.enum(["A4", "A3"]).nullable().optional(),
  mime_type: z.string().max(120),
  size_bytes: z.number().int().min(0),
  sha256,
  pages: z.number().int().min(1).nullable().optional(),
  valid: z.boolean(),
  validation: record.nullable().optional(),
});
export type JobFileRecord = z.infer<typeof jobFileRecordSchema>;

export { uuid as uuidSchema };
