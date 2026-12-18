import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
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
  // With partial prefetching Next.js can resolve cookies() while it prerenders a
  // prefetch, and from then on it rejects any read of the clock. The auth client
  // reads the clock the moment it looks at the session (is the token about to
  // expire?), which is exactly what happens once an administrator is signed in.
  // `await io()` ends the prerender here, so the session check only ever runs for
  // a real request. In Server Actions and Route Handlers it resolves immediately.
  await io();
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
