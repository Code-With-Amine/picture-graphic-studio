import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

/** Admin pages that must stay reachable without a session. */
const PUBLIC_ADMIN_PATHS = new Set(["/admin/login", "/admin/setup"]);

/**
 * Refreshes the Supabase session cookies for /admin requests and performs an
 * OPTIMISTIC redirect for visitors with no session. This is a convenience, not
 * a security boundary: every admin page, Server Action and database write
 * re-verifies the administrator (see src/lib/admin/auth.ts) and Row Level
 * Security enforces it a third time in Postgres.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { url, publishableKey } = getSupabaseEnv();

  // Create a fresh client per request; never keep it in a module-level variable.
  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
      },
    },
  });

  // IMPORTANT: no code between createServerClient and getClaims(). It validates
  // the JWT signature (locally for asymmetric keys) and refreshes expired tokens.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const { pathname } = request.nextUrl;
  if (!signedIn && pathname.startsWith("/admin") && !PUBLIC_ADMIN_PATHS.has(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/admin/login";
    loginUrl.search = "";
    if (pathname !== "/admin") loginUrl.searchParams.set("next", pathname);
    const redirect = NextResponse.redirect(loginUrl);
    // Preserve any cookies the refresh just set (e.g. cleared stale tokens).
    supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return supabaseResponse;
}
