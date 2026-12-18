/**
 * Public environment access.
 *
 * Only NEXT_PUBLIC_* values are read here, and each must be referenced with a
 * literal `process.env.NEXT_PUBLIC_…` expression so Next.js can inline it into
 * the browser bundle. The app deliberately has NO secret environment variables:
 * administrator operations run with the signed-in administrator's own session
 * and Row Level Security.
 */

export interface SupabaseEnv {
  url: string;
  publishableKey: string;
}

export function getSupabaseEnv(): SupabaseEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Missing Supabase configuration. Copy .env.example to .env.local and set " +
        "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
    );
  }
  return { url, publishableKey };
}

/** Absolute origin of the site (no trailing slash), for canonical URLs and order links. */
export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}
