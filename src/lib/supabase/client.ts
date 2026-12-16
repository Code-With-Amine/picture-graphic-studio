import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Browser Supabase client (publishable key only). It is a singleton, so calling
 * it repeatedly is cheap. Used for administrator image uploads, live price
 * re-validation in the cart, and customer preview uploads. All of those are
 * authorised by Row Level Security, never by trusting this client.
 */
export function createClient() {
  const { url, publishableKey } = getSupabaseEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
