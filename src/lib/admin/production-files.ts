import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKETS } from "@/lib/storage";

/** Deletes every file directly inside `prefix` of the private print-production bucket. */
export async function purgeFolder(supabase: SupabaseClient, prefix: string): Promise<void> {
  const bucket = supabase.storage.from(BUCKETS.printProduction);
  const { data, error } = await bucket.list(prefix, { limit: 200 });
  if (error || !data?.length) return;
  const files = data.filter((entry) => entry.id !== null).map((entry) => `${prefix}/${entry.name}`);
  if (files.length) await bucket.remove(files);
}

/** Removes everything stored for a product: <product id>/<version id>/<file>. Best effort; never throws. */
export async function purgeProductProduction(supabase: SupabaseClient, productId: string): Promise<void> {
  try {
    const { data } = await supabase.storage.from(BUCKETS.printProduction).list(productId, { limit: 200 });
    for (const folder of data ?? []) if (folder.id === null) await purgeFolder(supabase, `${productId}/${folder.name}`);
  } catch (error) {
    console.error("[admin] could not purge production files:", error instanceof Error ? error.message : error);
  }
}
