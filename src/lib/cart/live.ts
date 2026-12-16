"use client";

import { createClient } from "@/lib/supabase/client";
import type { LiveVariant } from "./reconcile";

export interface LiveStoreInfo {
  storeName: string;
  greeting: string;
  /** Digits only, or null when the owner has not configured WhatsApp yet. */
  whatsappNumber: string | null;
}

export interface LiveCartData {
  variants: Map<string, LiveVariant>;
  store: LiveStoreInfo;
}

/**
 * Asks the live catalogue (as an anonymous visitor, so Row Level Security hides
 * unpublished products and inactive variants) what the cart's variants cost
 * right now, and which WhatsApp number to use. Called right before the order
 * message is prepared so it never carries a stale price.
 */
export async function fetchLiveCartData(variantIds: string[]): Promise<LiveCartData> {
  const supabase = createClient();
  const ids = [...new Set(variantIds)];

  const [variantsResult, settingsResult] = await Promise.all([
    ids.length
      ? supabase.from("product_variants").select("id,product_id,size_label,material,price_cents").in("id", ids)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("store_settings").select("store_name,whatsapp_greeting,whatsapp_number").maybeSingle(),
  ]);

  if (variantsResult.error || settingsResult.error) {
    throw new Error("We couldn't reach the shop to check current prices. Please check your connection and try again.");
  }

  const variants = new Map<string, LiveVariant>();
  for (const row of variantsResult.data ?? []) {
    variants.set(row.id, {
      id: row.id,
      productId: row.product_id,
      sizeLabel: row.size_label,
      material: row.material,
      priceCents: row.price_cents,
    });
  }

  const s = settingsResult.data;
  return {
    variants,
    store: {
      storeName: s?.store_name || "StreamSphere",
      greeting: s?.whatsapp_greeting || "Hello! I would like to order:",
      whatsappNumber: s?.whatsapp_number ?? null,
    },
  };
}
