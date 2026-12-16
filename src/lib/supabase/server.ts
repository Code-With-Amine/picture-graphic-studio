import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Per-request Supabase client bound to the visitor's auth cookies. Use it in
 * Server Actions, Route Handlers and request-time Server Components (always
 * behind <Suspense> — it reads cookies()). Never share it across requests and
 * never call it inside a `use cache` scope; cached public reads use
 * createPublicClient() instead.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabaseEnv();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component, which cannot write cookies. Safe to
          // ignore: src/proxy.ts refreshes the session on every /admin request.
        }
      },
    },
  });
}
