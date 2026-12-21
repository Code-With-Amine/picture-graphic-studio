import type { Tables } from "@/lib/supabase/database.types";
import { DEFAULT_PRINT_SETTINGS, type CutlineConvention, type PrintSettings } from "./types";

type SettingsRow = Tables<"print_settings">;

const asRotation = (v: number): PrintSettings["rotationStepDeg"] => (v === 45 || v === 30 || v === 15 ? v : 90);

/** The print_settings row as the layout/PDF code wants it. */
export function settingsFromRow(row: SettingsRow | null | undefined): PrintSettings {
  if (!row) return structuredClone(DEFAULT_PRINT_SETTINGS);
  const c = (row.cutline ?? {}) as Partial<CutlineConvention>;
  const d = DEFAULT_PRINT_SETTINGS.cutline;
  return {
    defaultSheet: row.default_sheet === "A4" || row.default_sheet === "A3" ? row.default_sheet : "auto",
    marginMm: Number(row.margin_mm),
    minSpacingMm: Number(row.min_spacing_mm),
    allowRotation: row.allow_rotation,
    rotationStepDeg: asRotation(row.rotation_step_deg),
    maxDpi: row.max_dpi,
    slug: row.job_slug,
    cutline: {
      mode: c.mode === "rgb" ? "rgb" : "spot",
      spotName: typeof c.spotName === "string" && c.spotName ? c.spotName : d.spotName,
      layerName: typeof c.layerName === "string" && c.layerName ? c.layerName : d.layerName,
      alt: Array.isArray(c.alt) && c.alt.length === 4 ? (c.alt.map(Number) as CutlineConvention["alt"]) : d.alt,
      rgb: typeof c.rgb === "string" && /^#[0-9a-fA-F]{6}$/.test(c.rgb) ? c.rgb : d.rgb,
      strokePt: typeof c.strokePt === "number" ? c.strokePt : d.strokePt,
      overprint: typeof c.overprint === "boolean" ? c.overprint : d.overprint,
    },
  };
}

export function settingsToRow(s: PrintSettings) {
  return {
    default_sheet: s.defaultSheet,
    margin_mm: s.marginMm,
    min_spacing_mm: s.minSpacingMm,
    allow_rotation: s.allowRotation,
    rotation_step_deg: s.rotationStepDeg,
    max_dpi: s.maxDpi,
    job_slug: s.slug,
    cutline: s.cutline,
  };
}
