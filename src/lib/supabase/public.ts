import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Anonymous, cookie-less client for PUBLIC catalogue reads. Because it carries
 * no per-visitor state it is safe inside `use cache` scopes, and Row Level
 * Security guarantees it can only ever see published/active data.
 */
export function createPublicClient() {
  const { url, publishableKey } = getSupabaseEnv();
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
