import "server-only";
import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Server-side administrator authorisation.
 *
 * - Identity comes from supabase.auth.getUser(), which asks the Auth server to
 *   validate the session token (never the unverified cookie contents).
 * - "Is an administrator" comes from the database function public.is_admin(),
 *   the same check Row Level Security uses, so the UI gate and the data gate
 *   can never disagree.
 * - Every page AND every Server Action calls requireAdmin() itself; the proxy is
 *   only an optimistic redirect for visitors who are not signed in.
 */

type Client = Awaited<ReturnType<typeof createClient>>;

export interface AdminContext {
  supabase: Client;
  user: User | null;
  isAdmin: boolean;
}

/** One lookup per request, shared by the layout, the page and its actions. */
export const getAdminContext = cache(async (): Promise<AdminContext> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { supabase, user: null, isAdmin: false };
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return { supabase, user: data.user, isAdmin: isAdmin === true };
});

export interface SetupStatus {
  hasAdmin: boolean;
  armed: boolean;
}

export async function getSetupStatus(supabase?: Client): Promise<SetupStatus | null> {
  const client = supabase ?? (await createClient());
  const { data, error } = await client.rpc("admin_setup_status");
  if (error || !data || typeof data !== "object" || Array.isArray(data)) return null;
  const status = data as { has_admin?: boolean; armed?: boolean };
  return { hasAdmin: status.has_admin === true, armed: status.armed === true };
}

/** Only same-site /admin paths are accepted as a post-login destination (no open redirects). */
export function safeAdminPath(value: FormDataEntryValue | string | string[] | null | undefined, fallback = "/admin"): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return fallback;
  if (!/^\/admin(\/[A-Za-z0-9\-._~%/]*)?(\?[A-Za-z0-9\-._~%&=+/]*)?$/.test(raw) || raw.startsWith("//")) return fallback;
  if (raw === "/admin/login") return fallback;
  return raw;
}

/** Page/Server Action guard. Redirects instead of rendering anything for non-admins. */
export async function requireAdmin(): Promise<AdminContext & { user: User }> {
  const ctx = await getAdminContext();
  if (!ctx.user) redirect("/admin/login");
  if (!ctx.isAdmin) {
    const status = await getSetupStatus(ctx.supabase);
    // Nobody has claimed the shop yet: the signed-in owner is sent to claim it.
    if (status && !status.hasAdmin) redirect("/admin/setup");
    redirect("/admin/login?error=not-admin");
  }
  return { ...ctx, user: ctx.user };
}
