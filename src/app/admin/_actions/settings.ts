"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin/auth";
import { describeDbError, type ActionFailure } from "@/lib/admin/errors";
import { fieldErrors, settingsSchema } from "@/lib/admin/schemas";
import { BUCKETS } from "@/lib/storage";

export type SaveSettingsResult = { ok: true; whatsappNumber: string | null } | ActionFailure;

/** Store branding, announcement and the WhatsApp number orders are sent to. */
export async function saveSettings(input: unknown): Promise<SaveSettingsResult> {
  const { supabase } = await requireAdmin();

  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const next = { ...parsed.data, logo_path: parsed.data.logo_path ?? null, hero_image_path: parsed.data.hero_image_path ?? null };

  const { data: previous } = await supabase.from("store_settings").select("logo_path,hero_image_path").maybeSingle();
  const { error } = await supabase.from("store_settings").update(next).eq("id", true);
  if (error) return describeDbError(error, "the settings");

  const stale = [previous?.logo_path, previous?.hero_image_path].filter(
    (p): p is string => !!p && p !== next.logo_path && p !== next.hero_image_path,
  );
  if (stale.length) await supabase.storage.from(BUCKETS.brandAssets).remove(stale);

  updateTag("settings");
  return { ok: true, whatsappNumber: next.whatsapp_number };
}
