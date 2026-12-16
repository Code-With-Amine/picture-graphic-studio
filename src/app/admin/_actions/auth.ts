"use server";

import { redirect } from "next/navigation";
import { getAdminContext, safeAdminPath } from "@/lib/admin/auth";
import { loginSchema } from "@/lib/admin/schemas";
import { createClient } from "@/lib/supabase/server";

export interface FormState {
  error?: string;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Email + password sign-in. Failures are always the same message, so accounts cannot be probed. */
export async function signIn(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: "Enter your email address and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await pause(700); // slows down guessing; Supabase Auth also rate-limits per IP
    return { error: "Incorrect email or password." };
  }
  redirect(safeAdminPath(formData.get("next")));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

/**
 * Claims the shop for the signed-in user with the one-time setup code. All of
 * the checking happens inside the database function claim_first_admin(): it
 * compares a SHA-256 hash, burns the code, allows only one owner, and delays
 * every failure.
 */
export async function claimAdmin(_previous: FormState, formData: FormData): Promise<FormState> {
  const { supabase, user } = await getAdminContext();
  if (!user) redirect("/admin/login?next=/admin/setup");

  const code = String(formData.get("code") ?? "").trim();
  if (code.length < 16 || code.length > 64) return { error: "Enter the complete setup code." };

  const { error } = await supabase.rpc("claim_first_admin", { p_code: code });
  if (error) return { error: "That setup code is not valid, or setup has already been completed." };
  redirect("/admin");
}
